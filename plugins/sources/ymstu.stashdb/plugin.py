"""StashDB 刮削来源.

StashDB 是社区维护的影片数据库, 只提供 GraphQL 接口. 检索分三路: 指纹、番号、欧美日期号,
三路的结果都按番号自行比对, 不回退首条.

站内 ``code`` 与 Amane 的番号形态并不一致, 因此不能把番号直接当站内键:

- 厂牌前缀常被省略 (``HEYZO-3626`` 写作 ``heyzo-3626`` 或 ``3626``, ``KIN8-0236`` 写作 ``0236``);
- 无码日期号多一段序号 (``CARIBBEANCOM-082815`` 写作 ``082815_343``);
- FC2 只留商品 ID (``FC2-1265483`` 写作 ``1265483``);
- 欧美条目没有番号, 只有片商与发行日.

前三种按前缀分族, 取到片商后以编号检索; 欧美条目没有番号, 先按片商名解析出站内片商 id, 再以片商与
发行日做结构化检索. 番号里的片商段是连写小写 (``atkgalleria`` 对应 ``ATK Galleria``), 而 ``searchStudio``
按词匹配, 因此解析时由长到短截取前缀重试; 片商解析不到时退回取当天全量, 用折叠后的片商名与文件名消歧.
"""

from __future__ import annotations

import asyncio
import re
import unicodedata
from collections.abc import Awaitable, Iterable, Sequence
from dataclasses import dataclass
from datetime import date
from enum import IntEnum
from typing import Any, Protocol, override

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from amane.plugin import (
    ConnectivityOutcome,
    ContentType,
    FailureReason,
    FetchOptions,
    FilmActor,
    FilmSourcePlugin,
    FilmSourceProvider,
    HttpClient,
    MediaMetadata,
    PluginContext,
    RequestError,
    SearchQuery,
    SkipReason,
    SourceCapability,
    SourceDescriptor,
    SourceError,
    SourceTrait,
)

_GRAPHQL_URL = "https://stashdb.org/graphql"
_SCENE_URL = "https://stashdb.org/scenes/{scene_id}"

#: 番号检索一次取回的候选数. 命中判据严格, 多取的无关条目在比对阶段被丢弃.
_CANDIDATE_LIMIT = 40
#: ``searchScenes`` 的返回条数.
_SEARCH_LIMIT = 20
#: 欧美日期号按发行日取当天的全部条目; 实测单日不超过 300 条.
_DATE_LIMIT = 500
#: ``searchStudio`` 的候选数: 前缀越短候选越杂, 多取一些才能覆盖到目标片商.
_STUDIO_SEARCH_LIMIT = 25
#: 连写片商段最多截取这么多个前缀去检索, 免得长片商名把请求数拖长.
_STUDIO_TERM_LIMIT = 12
#: 前缀最短截到这么多个字符 (``mrluckylife`` 对应 ``Mr. LuckyLIFE``).
_STUDIO_PREFIX_MIN = 2


class StashDBConfig(BaseModel):
    """StashDB 来源配置."""

    # 字段名含 api_key: 任务记录的配置快照据此脱敏.
    model_config = ConfigDict(extra="forbid")

    api_key: str = Field(
        default="",
        title="API Key",
        description="StashDB 账户设置页生成的 API Key. 留空时本源不参与刮削.",
    )


class _Studio(BaseModel):
    name: str
    parent: _Studio | None = None


class _Performer(BaseModel):
    name: str
    gender: str | None = None


class _PerformerEntry(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    alias: str | None = Field(default=None, alias="as")
    performer: _Performer | None = None


class _Tag(BaseModel):
    name: str


class _Image(BaseModel):
    url: str
    width: int | None = None
    height: int | None = None


class _Scene(BaseModel):
    id: str
    title: str | None = None
    code: str | None = None
    details: str | None = None
    release_date: str | None = None
    duration: int | None = None
    director: str | None = None
    studio: _Studio | None = None
    performers: list[_PerformerEntry] = Field(default_factory=list)
    tags: list[_Tag] = Field(default_factory=list)
    images: list[_Image] = Field(default_factory=list)


class _SceneSlim(BaseModel):
    """发行日检索的读模型: 只取比对所需字段, 命中后再按 id 取详情."""

    id: str
    title: str | None = None
    code: str | None = None
    release_date: str | None = None
    studio: _Studio | None = None


class _Titled(Protocol):
    id: str
    title: str | None


_FULL_FIELDS = """id
      title
      code
      details
      release_date
      duration
      director
      studio { name parent { name } }
      performers { as performer { name gender } }
      tags { name }
      images { url width height }"""

_QUERY_SCENES = (
    "query Scenes($input: SceneQueryInput!) { queryScenes(input: $input) { scenes { " + _FULL_FIELDS + " } } }"
)
_QUERY_DATE_SCENES = (
    "query Scenes($input: SceneQueryInput!) { queryScenes(input: $input) { "
    "scenes { id title code release_date studio { name } } } }"
)
_QUERY_SEARCH = (
    "query Search($term: String!, $limit: Int!) { searchScenes(term: $term, limit: $limit) { scenes { "
    + _FULL_FIELDS
    + " } } }"
)
_QUERY_FINGERPRINTS = (
    "query Fingerprints($fingerprints: [[FingerprintQueryInput!]!]!) { "
    "findScenesBySceneFingerprints(fingerprints: $fingerprints) { " + _FULL_FIELDS + " } }"
)
_QUERY_SCENE = "query Scene($id: ID!) { findScene(id: $id) { " + _FULL_FIELDS + " } }"
_QUERY_STUDIO = "query Studio($name: String!) { findStudio(name: $name) { id name } }"
_QUERY_STUDIO_SEARCH = (
    "query StudioSearch($term: String!, $limit: Int!) { searchStudio(term: $term, limit: $limit) { id name } }"
)
_QUERY_ME = "query { me { name } }"


class _Match(IntEnum):
    """检索结果与入参的同一性, 声明顺序即精确度."""

    NONE = 0
    WITHOUT_LEADING_DIGITS = 1
    EXACT = 2


@dataclass(frozen=True, slots=True)
class _WesternNumber:
    name: str
    studio: str
    date: str


@dataclass(frozen=True, slots=True)
class _Family:
    """番号前缀 → StashDB 片商与站内编号形态.

    ``kind`` 决定检索键与站内 code 的比对方式:

    - ``digits``: 只留数字 (``HEYZO-3626``);
    - ``kin8``: 四位补零编号 (``KIN8-0236``);
    - ``date``: 日期段 (``CARIBBEANCOM-082815``);
    - ``literal``: 原样字母数字 (``HOT-N0752``).
    """

    pattern: re.Pattern[str]
    studios: tuple[str, ...]
    kind: str


@dataclass(frozen=True, slots=True)
class _FamilyMatch:
    family: _Family
    key: str


_FAMILIES: tuple[_Family, ...] = (
    _Family(re.compile(r"^HEYZO-(\d{2,})$"), ("Heyzo",), "digits"),
    _Family(re.compile(r"^KIN8-(\d{2,})$"), ("kin8tengoku",), "kin8"),
    _Family(re.compile(r"^CARIBBEANCOM-(\d{6})$"), ("Caribbeancom", "Caribbeancom Premium"), "date"),
    _Family(re.compile(r"^PONDO-(\d{6})$"), ("1Pondo",), "date"),
    _Family(re.compile(r"^10MUSUME-(\d{6})$"), ("10musume",), "date"),
    _Family(re.compile(r"^PACOPACOMAMA-(\d{6})$"), ("pacopacomama",), "date"),
    _Family(re.compile(r"^HOT-([A-Z]\d{2,}|\d{3,})$"), ("Tokyo-Hot",), "literal"),
)


class StashDBProvider(FilmSourceProvider):
    """GraphQL 检索. 缺 ``api_key`` 时不发请求, 一律视为未命中."""

    def __init__(self, http: HttpClient, api_key: str) -> None:
        self._http = http
        self._api_key = api_key
        self._studio_cache: dict[tuple[str, ...], tuple[str, ...]] = {}
        self._western_studio_cache: dict[str, tuple[str, ...]] = {}

    @override
    async def fetch(self, query: SearchQuery, options: FetchOptions | None = None) -> MediaMetadata | None:
        if not self._api_key:
            return None
        number = query.number.strip()
        if not number:
            return None
        if query.file_hash:
            fingerprinted = await self._by_fingerprint(query.file_hash)
            if fingerprinted is not None:
                return _to_metadata(fingerprinted, number, query.content_type)
        scene = await self._search(number, query.file_path)
        return _to_metadata(scene, number, query.content_type) if scene is not None else None

    @override
    async def check_connectivity(self) -> ConnectivityOutcome | None:
        """真发一次 ``me``: 它同时验证凭据与连通性, 且不受入口页重定向影响."""
        if not self._api_key:
            return ConnectivityOutcome.skipped(SkipReason.MISSING_CREDENTIAL, detail="api_key")
        try:
            await self._request(_QUERY_ME, {})
        except SourceError as exc:
            return ConnectivityOutcome.failed(exc.reason, url=_GRAPHQL_URL, http_status=exc.http_status)
        return ConnectivityOutcome.ok(_GRAPHQL_URL, None)

    async def _search(self, number: str, file_path: str | None) -> _Scene | None:
        western = _parse_western(number)
        if western is not None:
            return await self._search_western(western, file_path)
        family = _match_family(number)
        pending = [self._by_code(number), self._by_term(number)]
        if family is not None:
            pending.append(self._by_family(family))
        return _pick([scene for batch in await _collect(pending) for scene in batch], number, family, file_path)

    async def _by_code(self, number: str) -> list[_Scene]:
        batches = await _collect([self._scenes_by_code(code) for code in _code_variants(number)])
        return [scene for batch in batches for scene in batch]

    async def _scenes_by_code(self, code: str) -> list[_Scene]:
        data = await self._request(
            _QUERY_SCENES,
            {"input": {"code": {"value": code, "modifier": "INCLUDES"}, "per_page": _CANDIDATE_LIMIT}},
        )
        return _scenes(data.get("queryScenes"))

    async def _by_term(self, number: str) -> list[_Scene]:
        data = await self._request(_QUERY_SEARCH, {"term": number, "limit": _SEARCH_LIMIT})
        return _scenes(data.get("searchScenes"))

    async def _by_family(self, family: _FamilyMatch) -> list[_Scene]:
        studio_ids = await self._studio_ids(family.family.studios)
        if not studio_ids:
            return []
        data = await self._request(
            _QUERY_SCENES,
            {
                "input": {
                    "code": {"value": family.key, "modifier": "INCLUDES"},
                    "studios": {"value": list(studio_ids), "modifier": "INCLUDES"},
                    "per_page": _CANDIDATE_LIMIT,
                }
            },
        )
        return _scenes(data.get("queryScenes"))

    async def _by_fingerprint(self, file_hash: str) -> _Scene | None:
        data = await self._request(
            _QUERY_FINGERPRINTS,
            {"fingerprints": [[{"hash": file_hash, "algorithm": "OSHASH"}]]},
        )
        groups = data.get("findScenesBySceneFingerprints")
        if not isinstance(groups, list) or not groups:
            return None
        group = groups[0]
        if not isinstance(group, list) or not group:
            return None
        return _scene(group[0])

    async def _search_western(self, western: _WesternNumber, file_path: str | None) -> _Scene | None:
        """片商能解析成 id 时按「片商 + 发行日」结构化检索; 解析不到再退回当天全量, 按折叠名与文件名消歧."""
        studio_ids = await self._western_studio_ids(western.name)
        if studio_ids:
            hit = _unique_or_narrow(await self._date_scenes(western.date, studio_ids), file_path)
            if hit is not None:
                return await self._scene_by_id(hit.id)
        scenes = await self._date_scenes(western.date, None)
        matched = [
            scene
            for scene in scenes
            if scene.studio is not None and _fold_western_studio(scene.studio.name) == western.studio
        ]
        # 文件名里的厂牌名与站内片商名可能不同 (Blacked.Raw 与 Blacked); 片商对不上时退回按标题词元确认.
        hit = _unique_or_narrow(matched, file_path) if matched else _narrow_by_title(scenes, file_path)
        return await self._scene_by_id(hit.id) if hit is not None else None

    async def _date_scenes(self, release: str, studio_ids: Sequence[str] | None) -> list[_SceneSlim]:
        """当天的条目; 给定片商 id 时由服务端按片商过滤, 否则取全天."""
        input_: dict[str, Any] = {"date": {"value": release, "modifier": "EQUALS"}, "per_page": _DATE_LIMIT}
        if studio_ids:
            input_["studios"] = {"value": list(studio_ids), "modifier": "INCLUDES"}
        data = await self._request(_QUERY_DATE_SCENES, {"input": input_})
        return _slim_scenes(data.get("queryScenes"))

    async def _western_studio_ids(self, name: str) -> tuple[str, ...]:
        """番号里的片商写法与站内名不同 (``Blackedraw`` 与 ``Blacked Raw``): 逐个检索词试到折叠名对上为止."""
        if name not in self._western_studio_cache:
            folded = _fold_western_studio(name)
            found: list[str] = []
            for term in _studio_terms(name):
                try:
                    data = await self._request(_QUERY_STUDIO_SEARCH, {"term": term, "limit": _STUDIO_SEARCH_LIMIT})
                except SourceError:
                    data = {}
                results = data.get("searchStudio")
                for item in results if isinstance(results, list) else []:
                    if not isinstance(item, dict):
                        continue
                    studio_id, studio_name = item.get("id"), item.get("name")
                    if (
                        isinstance(studio_id, str)
                        and isinstance(studio_name, str)
                        and _fold_western_studio(studio_name) == folded
                    ):
                        found.append(studio_id)
                if found:
                    break
            self._western_studio_cache[name] = tuple(dict.fromkeys(found))
        return self._western_studio_cache[name]

    async def _scene_by_id(self, scene_id: str) -> _Scene | None:
        data = await self._request(_QUERY_SCENE, {"id": scene_id})
        return _scene(data.get("findScene"))

    async def _studio_ids(self, names: Sequence[str]) -> tuple[str, ...]:
        """片商名 → id; 全部候选名都查一遍, 名称不同的同族片商一并纳入检索."""
        key = tuple(names)
        if key not in self._studio_cache:
            found: list[str] = []
            for name in names:
                data = await self._request(_QUERY_STUDIO, {"name": name})
                studio = data.get("findStudio")
                if isinstance(studio, dict) and isinstance(studio.get("id"), str):
                    found.append(studio["id"])
            self._studio_cache[key] = tuple(dict.fromkeys(found))
        return self._studio_cache[key]

    async def _request(self, query: str, variables: dict[str, Any]) -> dict[str, Any]:
        try:
            payload = await self._http.post_json(
                _GRAPHQL_URL,
                json={"query": query, "variables": variables},
                headers={"ApiKey": self._api_key, "Accept": "application/json"},
            )
        except RequestError as exc:
            if exc.http_status == 401:
                raise SourceError(
                    FailureReason.LOGIN_REQUIRED,
                    http_status=401,
                    detail="api_key rejected",
                    url=_GRAPHQL_URL,
                ) from exc
            raise
        if not isinstance(payload, dict):
            raise SourceError(FailureReason.PARSE_ERROR, detail="unexpected response body", url=_GRAPHQL_URL)
        errors = payload.get("errors")
        if errors:
            raise SourceError(FailureReason.API_ERROR, detail=_error_detail(errors), url=_GRAPHQL_URL)
        data = payload.get("data")
        if not isinstance(data, dict):
            raise SourceError(FailureReason.PARSE_ERROR, detail="missing data", url=_GRAPHQL_URL)
        return data


class Plugin(FilmSourcePlugin):
    config_model = StashDBConfig

    @classmethod
    @override
    def descriptor(cls) -> SourceDescriptor:
        return SourceDescriptor(
            id="ymstu.stashdb",
            name="stashdb",
            version="0.1.2",
            capabilities=frozenset({SourceCapability.FILM_METADATA}),
            content_types=frozenset({"censored", "uncensored", "fc2", "amateur", "western"}),
            metadata_fields=frozenset(
                {
                    "title",
                    "plot",
                    "actors",
                    "directors",
                    "tags",
                    "release",
                    "runtime",
                    "studio",
                    "poster_urls",
                    "thumb_urls",
                }
            ),
            urls=("https://stashdb.org",),
            traits=frozenset({SourceTrait.USES_FILE_HASH}),
            rate_limit=4.0,
        )

    @override
    def build(self, context: PluginContext, config: BaseModel) -> FilmSourceProvider:
        if not isinstance(config, StashDBConfig):
            raise TypeError("unexpected config type")
        return StashDBProvider(context.http_client, config.api_key)


def _scenes(value: object) -> list[_Scene]:
    """``queryScenes`` / ``searchScenes`` 的 scenes 数组; 结构不符按空处理."""
    scenes = value.get("scenes") if isinstance(value, dict) else None
    if not isinstance(scenes, list):
        return []
    return [scene for item in scenes if (scene := _scene(item)) is not None]


def _slim_scenes(value: object) -> list[_SceneSlim]:
    scenes = value.get("scenes") if isinstance(value, dict) else None
    if not isinstance(scenes, list):
        return []
    return [_slim_scene(item) for item in scenes]


def _slim_scene(value: object) -> _SceneSlim:
    if not isinstance(value, dict):
        raise SourceError(FailureReason.PARSE_ERROR, detail="scene is not an object", url=_GRAPHQL_URL)
    return _validated(_SceneSlim, value)


def _scene(value: object) -> _Scene | None:
    if not isinstance(value, dict):
        return None
    return _validated(_Scene, value)


def _validated[ModelT: BaseModel](model: type[ModelT], value: dict[str, Any]) -> ModelT:
    """读模型不符时按 PARSE_ERROR 上报, 不把 pydantic 全文写进 detail."""
    try:
        return model.model_validate(value)
    except ValidationError as exc:
        paths = [".".join(str(part) for part in error["loc"]) for error in exc.errors()]
        detail = ", ".join(dict.fromkeys(path for path in paths if path))[:300] or "schema mismatch"
        raise SourceError(FailureReason.PARSE_ERROR, detail=detail, url=_GRAPHQL_URL) from exc


async def _collect(batches: Sequence[Awaitable[list[_Scene]]]) -> list[list[_Scene]]:
    """并发取候选: 单路失败不拖累其它路, 全部失败才上报第一处错误."""
    results = await asyncio.gather(*batches, return_exceptions=True)
    succeeded: list[list[_Scene]] = []
    failure: BaseException | None = None
    for result in results:
        if isinstance(result, BaseException):
            failure = failure or result
        else:
            succeeded.append(result)
    if failure is not None and not succeeded:
        raise failure
    return succeeded


def _pick(
    scenes: Iterable[_Scene],
    number: str,
    family: _FamilyMatch | None,
    file_path: str | None,
) -> _Scene | None:
    """候选 → 命中的条目. 只认唯一命中; 多条同精度时用文件名消歧, 仍不唯一即未命中."""
    exact: list[_Scene] = []
    loose: list[_Scene] = []
    seen: set[str] = set()
    for scene in scenes:
        if scene.id in seen:
            continue
        seen.add(scene.id)
        match _match_level(scene, number, family):
            case _Match.EXACT:
                exact.append(scene)
            case _Match.WITHOUT_LEADING_DIGITS:
                loose.append(scene)
            case _Match.NONE:
                pass
    if exact:
        return _unique_or_narrow(exact, file_path)
    return _unique_or_narrow(loose, file_path)


def _unique_or_narrow[TitledT: _Titled](candidates: Sequence[TitledT], file_path: str | None) -> TitledT | None:
    if len(candidates) == 1:
        return candidates[0]
    return _narrow_by_title(candidates, file_path)


def _narrow_by_title[TitledT: _Titled](candidates: Sequence[TitledT], file_path: str | None) -> TitledT | None:
    """候选标题的每个词元都出现在路径里才算对上, 只取唯一一条."""
    if not file_path:
        return None
    haystack = _tokens(file_path)
    verified = [
        candidate for candidate in candidates if (tokens := _tokens(candidate.title or "")) and tokens <= haystack
    ]
    return verified[0] if len(verified) == 1 else None


def _match_level(scene: _Scene, number: str, family: _FamilyMatch | None) -> _Match:
    level = max(_number_match(scene.code or "", number), _number_match(scene.title or "", number))
    if family is not None and _family_code_matches(family, scene):
        return _Match.EXACT
    return level


def _family_code_matches(family: _FamilyMatch, scene: _Scene) -> bool:
    """站内 code 的编号与检索编号相同, 且片商属于该族."""
    if scene.studio is None:
        return False
    studios = {_fold_studio(name) for name in family.family.studios}
    if _fold_studio(scene.studio.name) not in studios:
        return False
    return _family_code_key(family.family, scene.code or "") == family.key


def _match_family(number: str) -> _FamilyMatch | None:
    upper = number.upper()
    for family in _FAMILIES:
        match = family.pattern.match(upper)
        if match is not None:
            return _FamilyMatch(family, _family_query_key(family, match.group(1)))
    return None


def _family_query_key(family: _Family, raw: str) -> str:
    match family.kind:
        case "kin8":
            return raw.zfill(4)
        case "literal":
            return raw.casefold()
        case _:
            return raw


def _family_code_key(family: _Family, code: str) -> str | None:
    match family.kind:
        case "digits":
            folded = _fold_number(code)
            return folded.removeprefix("heyzo") or None
        case "kin8":
            digits = "".join(ch for ch in code if ch.isdigit())
            return digits.zfill(4) if digits else None
        case "date":
            match = _DATE_CODE.match(code)
            return match.group(1) if match else None
        case _:
            return _fold_number(code) or None


def _code_variants(number: str) -> tuple[str, ...]:
    """站内可能使用的检索词: 原样、FC2 商品 ID、去掉开头数字段后的番号."""
    variants = [number]
    article_id = _fc2_article_id(number)
    if article_id is not None:
        variants.append(article_id)
    elif (match := _LEADING_DIGITS.match(number)) is not None:
        variants.append(number[match.end() :])
    return tuple(dict.fromkeys(variants))


def _to_metadata(scene: _Scene, number: str, content_type: ContentType | None) -> MediaMetadata:
    """条目 → 元数据. ``number`` 用检索时的番号, 站内键另放 ``external_id``, 两者不得分叉."""
    images = _image_urls(scene.images)
    actors: list[FilmActor] = []
    for entry in scene.performers:
        name = entry.alias or (entry.performer.name if entry.performer else None)
        if not name:
            continue
        gender = _gender_value(entry.performer.gender if entry.performer else None)
        actors.append(FilmActor.model_validate({"name": name, "gender": gender}))
    return MediaMetadata(
        number=number,
        title=scene.title or None,
        actors=actors,
        studio=scene.studio.name if scene.studio else None,
        release=scene.release_date,
        runtime=_runtime_minutes(scene.duration),
        tags=[tag.name for tag in scene.tags if tag.name],
        plot=scene.details or None,
        directors=[scene.director] if scene.director else [],
        poster_urls=[] if content_type in _CROP_CONTENT_TYPES else images,
        thumb_urls=images,
        external_id=scene.id,
        source_url=_SCENE_URL.format(scene_id=scene.id),
    )


def _gender_value(value: str | None) -> str:
    """StashDB 的性别取值大写; Amane 只区分女 / 男 / 未知."""
    return {"FEMALE": "female", "MALE": "male"}.get(value or "", "unknown")


def _runtime_minutes(duration: int | None) -> int | None:
    if duration is None or duration <= 0:
        return None
    return duration // 60


#: 这些类型由 Amane 从封面裁出竖版海报, 插件不得占用海报位, 否则横版图会顶替裁切结果.
_CROP_CONTENT_TYPES: frozenset[ContentType] = frozenset({ContentType.CENSORED, ContentType.UNCENSORED})


def _image_urls(images: Sequence[_Image]) -> list[str]:
    """StashDB 只给横版场景图, 取面积最大的一张. 其余类型把同一张图也当海报 (资源按 URL 去重)."""
    candidates = [image for image in images if image.url]
    if not candidates:
        return []
    best = max(candidates, key=lambda image: (image.width or 0) * (image.height or 0))
    return [best.url]


def _error_detail(errors: object) -> str:
    if not isinstance(errors, list):
        return "graphql errors"
    messages = [
        message
        for item in errors
        if isinstance(item, dict) and isinstance((message := item.get("message")), str) and message
    ]
    return "; ".join(dict.fromkeys(messages))[:300] or "graphql errors"


# --- 番号比对 -----------------------------------------------------------------
# 与内置来源共用同一套判定口径; 插件只能导入 ``amane.plugin``, 因此在本文件维护一份.

_FOLD = re.compile(r"[^0-9a-z]+")
_LEADING_DIGITS = re.compile(r"^\d+(?=[a-z])", re.IGNORECASE)
_FC2_NUMBER = re.compile(r"^fc2(?:_?ppv)?_?(\d+)$")
_WESTERN_NUMBER = re.compile(r"^(?P<studio>.+?)[._-](?P<year>\d{4}|\d{2})[._-](?P<month>\d{2})[._-](?P<day>\d{2})$")
#: 无码日期号在站内的编号: 六位日期后接 ``_`` 或 ``-`` 与序号.
_DATE_CODE = re.compile(r"^(\d{6})[_-]")


def _fold_number(number: str) -> str:
    """大小写、短横线与空格视为同一番号; ``_`` 是番号自身的字符, 不折叠."""
    return number.casefold().replace("-", "").replace(" ", "")


def _fold_studio(name: str) -> str:
    """片商名折叠: 忽略大小写与非字母数字."""
    return "".join(ch for ch in unicodedata.normalize("NFKC", name).casefold() if ch.isalnum())


#: 站内片商名常带域名后缀, 番号里的片商段不带 (``Nubiles.26.12.09`` 对应 ``Nubiles.net``).
_STUDIO_TLDS = (".com", ".net", ".org", ".xxx")


def _fold_western_studio(name: str) -> str:
    """欧美片商名折叠: 在 ``_fold_studio`` 之上把 ``&`` 读作 ``et`` 并去掉域名后缀."""
    text = unicodedata.normalize("NFKC", name).casefold().replace("&", "et")
    for tld in _STUDIO_TLDS:
        if text.endswith(tld):
            text = text[: -len(tld)]
            break
    return "".join(ch for ch in text if ch.isalnum())


def _studio_terms(name: str) -> tuple[str, ...]:
    """``searchStudio`` 的检索词: 原写法在前, 其后是由长到短的前缀."""
    prefixes = [name[:length] for length in range(len(name) - 1, _STUDIO_PREFIX_MIN - 1, -1)]
    return tuple(dict.fromkeys([name, *prefixes]))[:_STUDIO_TERM_LIMIT]


def _split_leading_digits(number: str) -> tuple[str, str]:
    folded = _fold_number(number)
    match = _LEADING_DIGITS.match(folded)
    return (match.group(), folded[match.end() :]) if match else ("", folded)


def _number_structure(number: str) -> tuple[str, ...]:
    """按短横线切段并折叠, 首段剥掉开头的数字段; 结果即短横线的位置."""
    segments = [_fold_number(segment) for segment in number.split("-")]
    _digits, head = _split_leading_digits(segments[0])
    return (head, *segments[1:])


def _same_dash_layout(left: str, right: str) -> bool:
    if "-" not in left or "-" not in right:
        return True
    return _number_structure(left) == _number_structure(right)


def _fc2_article_id(number: str) -> str | None:
    match = _FC2_NUMBER.match(_fold_number(number))
    return match.group(1) if match else None


def _parse_western(number: str) -> _WesternNumber | None:
    """``Studio.YY.MM.DD`` → 片商原写法、折叠片商与 ``YYYY-MM-DD``; 2 位年份一律按 20xx 解读."""
    match = _WESTERN_NUMBER.match(number.strip())
    if match is None:
        return None
    year = match["year"]
    full_year = year if len(year) == 4 else f"20{year}"
    release = f"{full_year}-{match['month']}-{match['day']}"
    try:
        date.fromisoformat(release)
    except ValueError:
        return None
    studio = match["studio"]
    return _WesternNumber(name=studio, studio=_fold_western_studio(studio), date=release)


def _number_match(found: str, query: str) -> _Match:
    """站内番号与检索番号是否同一部, 以及精确度.

    ``EXACT``: 折叠后相等 (短横线位置须一致), FC2 商品 ID 相同, 或同为欧美日期号且片商与
    发行日相同. ``WITHOUT_LEADING_DIGITS``: 只有一侧写了开头的数字段, 其余部分仍须全等.
    """
    if not found or not query:
        return _Match.NONE
    same_layout = _same_dash_layout(found, query)
    if same_layout and _fold_number(found) == _fold_number(query):
        return _Match.EXACT
    if (article_id := _fc2_article_id(found)) is not None and article_id == _fc2_article_id(query):
        return _Match.EXACT
    if (western := _parse_western(found)) is not None and western == _parse_western(query):
        return _Match.EXACT
    found_digits, found_rest = _split_leading_digits(found)
    query_digits, query_rest = _split_leading_digits(query)
    if found_digits and found_digits == query_digits and found_rest == query_rest:
        # 同一段开头的数字被短横线切开 (``300-MIUM-665`` 与 ``300MIUM-665``).
        return _Match.EXACT
    if same_layout and found_rest == query_rest and not (found_digits and query_digits):
        return _Match.WITHOUT_LEADING_DIGITS
    return _Match.NONE


def _tokens(text: str) -> set[str]:
    """比对用的词元: 折叠大小写与重音, 丢弃单字符噪声, 保留纯数字词元."""
    folded = unicodedata.normalize("NFKD", text).casefold()
    stripped = "".join(ch for ch in folded if not unicodedata.combining(ch))
    return {
        token
        for token in _FOLD.split(stripped.replace("'", "").replace("\u2019", ""))
        if token.isdigit() or len(token) > 1
    }
