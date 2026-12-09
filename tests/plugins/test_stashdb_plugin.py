"""StashDB 插件的检索、命中判定与失败分类."""

from __future__ import annotations

import sys
from collections.abc import Callable, Sequence
from pathlib import Path
from types import ModuleType
from typing import Any, cast

import pytest
from pydantic import ValidationError

from amane.crawlers.http import HttpClient
from amane.crawlers.models import SearchQuery
from amane.enums import ActorGender
from amane.net.errors import FailureKind, FailureReason, RequestError, RequestFailure, SourceError
from amane.net.http import WebClient
from amane.parsing.file_info import ContentType
from amane.plugin import FilmSourcePlugin, FilmSourceProvider, PluginContext
from amane.plugins.packaging import load_plugin, module_name

PLUGIN_ID = "ymstu.stashdb"
PLUGIN_DIR = Path(__file__).resolve().parents[2] / "plugins" / "sources" / PLUGIN_ID

Handler = Callable[[str, dict[str, Any]], dict[str, Any]]


class FakeGraphQL:
    """记录请求并按 query 分派应答; 不发网络请求."""

    def __init__(self, handler: Handler) -> None:
        self.calls: list[dict[str, Any]] = []
        self.headers: list[dict[str, str]] = []
        self._handler = handler

    async def post_json(self, url: str, *, json: dict[str, Any], headers: dict[str, str] | None = None) -> object:
        self.calls.append(json)
        self.headers.append(headers or {})
        return self._handler(json["query"], json.get("variables") or {})


def scene(
    scene_id: str = "scene-1",
    *,
    title: str | None = None,
    code: str | None = None,
    release_date: str | None = None,
    duration: int | None = None,
    details: str | None = None,
    director: str | None = None,
    studio: str | None = None,
    performers: Sequence[dict[str, Any]] = (),
    tags: Sequence[str] = (),
    images: Sequence[dict[str, Any]] = (),
) -> dict[str, Any]:
    return {
        "id": scene_id,
        "title": title,
        "code": code,
        "release_date": release_date,
        "duration": duration,
        "details": details,
        "director": director,
        "studio": {"name": studio} if studio else None,
        "performers": list(performers),
        "tags": [{"name": name} for name in tags],
        "images": list(images),
    }


def router(
    *,
    code: Callable[[str], Sequence[dict[str, Any]]] | None = None,
    studio_code: Callable[[str, Sequence[str]], Sequence[dict[str, Any]]] | None = None,
    term: Callable[[str], Sequence[dict[str, Any]]] | None = None,
    date_scenes: Callable[[str], Sequence[dict[str, Any]]] | None = None,
    date_input: Callable[[dict[str, Any]], Sequence[dict[str, Any]]] | None = None,
    studios: dict[str, str] | None = None,
    studio_search: Callable[[str], Sequence[dict[str, Any]]] | None = None,
    detail: dict[str, dict[str, Any]] | None = None,
    fingerprints: Sequence[Sequence[dict[str, Any]]] | None = None,
    errors: Sequence[dict[str, Any]] | None = None,
    raise_error: Exception | None = None,
) -> Handler:
    """按 query 文本分派: 指纹、片商、详情、片商检索、全文检索、番号检索、发行日检索."""

    def handler(query: str, variables: dict[str, Any]) -> dict[str, Any]:
        if raise_error is not None:
            raise raise_error
        if errors is not None:
            return {"data": None, "errors": list(errors)}
        if "findScenesBySceneFingerprints" in query:
            return {"data": {"findScenesBySceneFingerprints": list(fingerprints or [])}}
        if "findStudio" in query:
            name = cast(str, variables["name"])
            found = studios or {}
            value = {"id": found[name], "name": name} if name in found else None
            return {"data": {"findStudio": value}}
        if "searchStudio" in query:
            results = studio_search(cast(str, variables["term"])) if studio_search else ()
            return {"data": {"searchStudio": list(results)}}
        if "findScene(id:" in query:
            return {"data": {"findScene": (detail or {}).get(cast(str, variables["id"]))}}
        if "me {" in query:
            return {"data": {"me": {"name": "tester"}}}
        if "searchScenes" in query:
            scenes = term(cast(str, variables["term"])) if term else ()
            return {"data": {"searchScenes": {"scenes": list(scenes)}}}
        input_ = cast(dict[str, Any], variables["input"])
        if "date" in input_:
            if date_input is not None:
                return {"data": {"queryScenes": {"scenes": list(date_input(input_))}}}
            scenes = date_scenes(cast(str, input_["date"]["value"])) if date_scenes else ()
            return {"data": {"queryScenes": {"scenes": list(scenes)}}}
        code_value = cast(str, input_["code"]["value"])
        if "studios" in input_:
            ids = cast(list[str], input_["studios"]["value"])
            scenes = studio_code(code_value, ids) if studio_code else ()
        else:
            scenes = code(code_value) if code else ()
        return {"data": {"queryScenes": {"scenes": list(scenes)}}}

    return handler


@pytest.fixture(scope="module")
def plugin_module() -> ModuleType:
    loaded = load_plugin(PLUGIN_ID, PLUGIN_DIR)
    assert isinstance(loaded.plugin, FilmSourcePlugin)
    return cast(ModuleType, sys.modules[module_name(PLUGIN_ID)])


@pytest.fixture(scope="module")
def plugin_type(plugin_module: ModuleType) -> type[FilmSourcePlugin]:
    return cast(type[FilmSourcePlugin], plugin_module.Plugin)


def build_provider(
    plugin_type: type[FilmSourcePlugin],
    handler: Handler,
    *,
    api_key: str = "test-key",
    tmp_path: Path | None = None,
) -> tuple[FilmSourceProvider, FakeGraphQL]:
    http = FakeGraphQL(handler)
    context = PluginContext(
        source_id=PLUGIN_ID,
        http_client=cast(HttpClient, http),
        web_client=cast(WebClient, object()),
        data_dir=tmp_path or Path(),
    )
    config = plugin_type().validate_config({"enabled": True, "config": {"api_key": api_key}})
    return plugin_type().build(context, config), http


def test_descriptor_declares_supported_surface(plugin_module: ModuleType) -> None:
    descriptor = plugin_module.Plugin.descriptor()
    assert descriptor.id == PLUGIN_ID
    assert descriptor.name == "stashdb"
    assert descriptor.capabilities == frozenset({"film_metadata"})
    assert descriptor.content_types == frozenset({"censored", "uncensored", "fc2", "amateur", "western"})
    assert "thumb_urls" in descriptor.metadata_fields
    assert "poster_urls" in descriptor.metadata_fields
    assert descriptor.traits == frozenset({"uses_file_hash"})
    assert descriptor.urls == ("https://stashdb.org",)


def test_config_rejects_unknown_keys(plugin_type: type[FilmSourcePlugin]) -> None:
    plugin = plugin_type()
    with pytest.raises(ValidationError):
        plugin.validate_config({"enabled": True, "config": {"token": "x"}})
    assert plugin.validate_config({"enabled": True, "config": {}})


@pytest.mark.asyncio
async def test_missing_api_key_skips_requests(plugin_type: type[FilmSourcePlugin]) -> None:
    provider, http = build_provider(plugin_type, router(), api_key="")
    assert await provider.fetch(SearchQuery("SSIS-001")) is None
    assert http.calls == []
    outcome = await provider.check_connectivity()
    assert outcome is not None
    assert outcome.skip_reason is not None


@pytest.mark.asyncio
async def test_code_hit_maps_metadata(plugin_type: type[FilmSourcePlugin]) -> None:
    payload = scene(
        "s1",
        title="SSIS-001",
        code="SSIS-001",
        release_date="2024-01-01",
        duration=8826,
        details="plot",
        director="Dir",
        studio="S1",
        performers=[
            {"as": None, "performer": {"name": "Aki", "gender": "FEMALE"}},
            {"as": "Alias", "performer": {"name": "Real", "gender": "MALE"}},
            {"as": None, "performer": {"name": "Other", "gender": "TRANSGENDER_FEMALE"}},
        ],
        tags=["Tag"],
        images=[
            {"url": "https://img/small.jpg", "width": 400, "height": 300},
            {"url": "https://img/large.jpg", "width": 1600, "height": 1200},
        ],
    )
    provider, http = build_provider(plugin_type, router(code=lambda value: [payload] if value == "SSIS-001" else []))

    metadata = await provider.fetch(SearchQuery("SSIS-001", content_type=ContentType.CENSORED))

    assert metadata is not None
    assert metadata.number == "SSIS-001"
    assert metadata.title == "SSIS-001"
    assert metadata.studio == "S1"
    assert metadata.release == "2024-01-01"
    assert metadata.runtime == 147
    assert metadata.plot == "plot"
    assert metadata.directors == ["Dir"]
    assert metadata.tags == ["Tag"]
    assert metadata.external_id == "s1"
    assert metadata.source_url == "https://stashdb.org/scenes/s1"
    assert metadata.thumb_urls == ["https://img/large.jpg"]
    assert metadata.poster_urls == []
    assert [(actor.name, actor.gender) for actor in metadata.actors] == [
        ("Aki", ActorGender.FEMALE),
        ("Alias", ActorGender.MALE),
        ("Other", ActorGender.UNKNOWN),
    ]
    assert http.headers[0]["ApiKey"] == "test-key"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("content_type", "expected"),
    [
        pytest.param(ContentType.CENSORED, [], id="censored-crops-poster"),
        pytest.param(ContentType.UNCENSORED, [], id="uncensored-crops-poster"),
        pytest.param(ContentType.WESTERN, ["https://img/one.jpg"], id="western-reuses-image"),
        pytest.param(ContentType.FC2, ["https://img/one.jpg"], id="fc2-reuses-image"),
        pytest.param(None, ["https://img/one.jpg"], id="unknown-type-reuses-image"),
    ],
)
async def test_poster_reuse_depends_on_content_type(
    plugin_type: type[FilmSourcePlugin], content_type: ContentType | None, expected: list[str]
) -> None:
    payload = scene(
        "s1", title="T", code="SSIS-001", images=[{"url": "https://img/one.jpg", "width": 800, "height": 538}]
    )
    provider, _ = build_provider(plugin_type, router(code=lambda value: [payload]))

    metadata = await provider.fetch(SearchQuery("SSIS-001", content_type=content_type))

    assert metadata is not None
    assert metadata.poster_urls == expected
    assert metadata.thumb_urls == ["https://img/one.jpg"]


@pytest.mark.asyncio
async def test_title_only_hit(plugin_type: type[FilmSourcePlugin]) -> None:
    """站内 code 为空时按标题确认: SSIS-936 就落在这条路径上."""
    payload = scene("s1", title="SSIS-936", code=None, studio="S1")
    provider, _ = build_provider(plugin_type, router(term=lambda term: [payload] if term == "SSIS-936" else []))

    metadata = await provider.fetch(SearchQuery("SSIS-936"))

    assert metadata is not None
    assert metadata.external_id == "s1"


@pytest.mark.asyncio
async def test_unrelated_candidates_are_not_a_hit(plugin_type: type[FilmSourcePlugin]) -> None:
    noise = [scene("x", title="Patient 001 - Treatment 02", code=None), scene("y", title="SDMU-936", code="SDMU-936")]
    provider, _ = build_provider(plugin_type, router(term=lambda term: noise, code=lambda value: noise))

    assert await provider.fetch(SearchQuery("SSIS-936")) is None


@pytest.mark.asyncio
async def test_one_failing_path_does_not_discard_other_hits(plugin_type: type[FilmSourcePlugin]) -> None:
    """三路检索互为冗余: 单路报错时, 其它路的命中仍然有效."""
    payload = scene("s1", title="SSIS-936", code="SSIS-936")

    def failing_code(value: str) -> Sequence[dict[str, Any]]:
        raise SourceError(FailureReason.API_ERROR, detail="boom")

    provider, _ = build_provider(plugin_type, router(code=failing_code, term=lambda term: [payload]))

    metadata = await provider.fetch(SearchQuery("SSIS-936"))

    assert metadata is not None
    assert metadata.external_id == "s1"


@pytest.mark.asyncio
async def test_ambiguous_hit_needs_file_path(plugin_type: type[FilmSourcePlugin]) -> None:
    first = scene("s1", title="First Scene", code="SSIS-001")
    second = scene("s2", title="Second Scene", code="SSIS-001")
    provider, _ = build_provider(plugin_type, router(code=lambda value: [first, second] if value == "SSIS-001" else []))

    assert await provider.fetch(SearchQuery("SSIS-001")) is None
    narrowed = await provider.fetch(SearchQuery("SSIS-001", file_path="/media/SSIS-001 Second Scene.mp4"))
    assert narrowed is not None
    assert narrowed.external_id == "s2"


@pytest.mark.asyncio
async def test_fc2_hit_uses_article_id(plugin_type: type[FilmSourcePlugin]) -> None:
    payload = scene("s1", title="FC2-PPV-1265483", code="1265483", studio="FC2")

    def code(value: str) -> Sequence[dict[str, Any]]:
        return [payload] if value == "1265483" else []

    provider, http = build_provider(plugin_type, router(code=code))
    metadata = await provider.fetch(SearchQuery("FC2-1265483"))

    assert metadata is not None
    assert metadata.external_id == "s1"
    codes = [call["variables"]["input"]["code"]["value"] for call in http.calls if "input" in call["variables"]]
    assert codes == ["FC2-1265483", "1265483"]


@pytest.mark.asyncio
async def test_western_hit_filters_by_folded_studio(plugin_type: type[FilmSourcePlugin]) -> None:
    slim = scene("s1", title="Neon Beach", studio="Blacked Raw", release_date="2024-10-15")
    other = scene("s2", title="Anal After Hours", studio="Tushy Raw", release_date="2024-10-15")
    full = scene("s1", title="Neon Beach", studio="Blacked Raw", release_date="2024-10-15", duration=1800)
    seen: list[str] = []

    def date_scenes(value: str) -> Sequence[dict[str, Any]]:
        seen.append(value)
        return [slim, other]

    provider, _ = build_provider(
        plugin_type,
        router(date_scenes=date_scenes, detail={"s1": full}),
    )
    metadata = await provider.fetch(SearchQuery("Blackedraw.24.10.15"))

    assert metadata is not None
    assert metadata.external_id == "s1"
    assert metadata.runtime == 30
    assert seen == ["2024-10-15"]


@pytest.mark.asyncio
async def test_western_queries_studio_and_date_structurally(plugin_type: type[FilmSourcePlugin]) -> None:
    """片商能解析成 id 时, 发行日与片商都交给服务端过滤, 不取当天全量."""
    slim = scene("s1", title="Neon Beach", studio="Blacked Raw", release_date="2024-10-15")
    inputs: list[dict[str, Any]] = []

    def date_input(value: dict[str, Any]) -> Sequence[dict[str, Any]]:
        inputs.append(value)
        return [slim]

    provider, _ = build_provider(
        plugin_type,
        router(
            date_input=date_input,
            studio_search=lambda term: [{"id": "st-blacked-raw", "name": "Blacked Raw"}],
            detail={"s1": slim},
        ),
    )
    metadata = await provider.fetch(SearchQuery("Blackedraw.24.10.15"))

    assert metadata is not None
    assert metadata.external_id == "s1"
    assert inputs[0]["date"] == {"value": "2024-10-15", "modifier": "EQUALS"}
    assert inputs[0]["studios"] == {"value": ["st-blacked-raw"], "modifier": "INCLUDES"}
    assert len(inputs) == 1


@pytest.mark.asyncio
async def test_western_retries_date_only_when_studio_filter_misses(plugin_type: type[FilmSourcePlugin]) -> None:
    """片商 id 过滤不到条目时退回当天全量, 避免片商名解析偏差直接判未命中."""
    slim = scene("s1", title="Neon Beach", studio="Blacked Raw", release_date="2024-10-15")
    inputs: list[dict[str, Any]] = []

    def date_input(value: dict[str, Any]) -> Sequence[dict[str, Any]]:
        inputs.append(value)
        return [] if "studios" in value else [slim]

    provider, _ = build_provider(
        plugin_type,
        router(
            date_input=date_input,
            studio_search=lambda term: [{"id": "st-wrong", "name": "Blacked Raw"}],
            detail={"s1": slim},
        ),
    )
    metadata = await provider.fetch(SearchQuery("Blackedraw.24.10.15"))

    assert metadata is not None
    assert [("studios" in value) for value in inputs] == [True, False]


@pytest.mark.asyncio
async def test_western_ignores_studio_search_without_folded_match(plugin_type: type[FilmSourcePlugin]) -> None:
    """片商检索的候选折叠后对不上番号里的片商名时不得使用, 否则会过滤掉正确条目."""
    slim = scene("s1", title="Neon Beach", studio="Blacked Raw", release_date="2024-10-15")
    inputs: list[dict[str, Any]] = []

    def date_input(value: dict[str, Any]) -> Sequence[dict[str, Any]]:
        inputs.append(value)
        return [slim]

    provider, _ = build_provider(
        plugin_type,
        router(
            date_input=date_input,
            studio_search=lambda term: [{"id": "st-blacked", "name": "Blacked"}],
            detail={"s1": slim},
        ),
    )
    metadata = await provider.fetch(SearchQuery("Blackedraw.24.10.15"))

    assert metadata is not None
    assert len(inputs) == 1
    assert "studios" not in inputs[0]


@pytest.mark.asyncio
async def test_western_resolves_concatenated_studio_by_prefix(plugin_type: type[FilmSourcePlugin]) -> None:
    """番号片商段是连写小写时, 由长到短截取前缀检索, 命中后不再继续截短."""
    slim = scene("s1", title="Neon Beach", studio="ATK Galleria", release_date="2024-10-15")
    terms: list[str] = []
    inputs: list[dict[str, Any]] = []

    def studio_search(term: str) -> Sequence[dict[str, Any]]:
        terms.append(term)
        if term == "Atk":
            return [{"id": "st-atk-galleria", "name": "ATK Galleria"}]
        return [{"id": "st-atk-premium", "name": "ATK Premium"}]

    def date_input(value: dict[str, Any]) -> Sequence[dict[str, Any]]:
        inputs.append(value)
        return [slim]

    provider, _ = build_provider(
        plugin_type,
        router(studio_search=studio_search, date_input=date_input, detail={"s1": slim}),
    )
    metadata = await provider.fetch(SearchQuery("Atkgalleria.24.10.15"))

    assert metadata is not None
    assert terms[0] == "Atkgalleria"
    assert terms[-1] == "Atk"
    assert inputs[0]["studios"] == {"value": ["st-atk-galleria"], "modifier": "INCLUDES"}


@pytest.mark.parametrize(
    ("number", "studio_name", "studio_id"),
    [
        ("Nubiles.24.10.15", "Nubiles.net", "st-nubiles"),
        ("Jacquieetmicheltv.24.10.15", "Jacquie & Michel TV", "st-jacquie"),
    ],
)
@pytest.mark.asyncio
async def test_western_folds_domain_suffix_and_ampersand(
    plugin_type: type[FilmSourcePlugin],
    number: str,
    studio_name: str,
    studio_id: str,
) -> None:
    """站内片商名带域名后缀或 ``&`` 时, 折叠后仍与番号里的片商段对得上."""
    slim = scene("s1", title="Neon Beach", studio=studio_name, release_date="2024-10-15")
    inputs: list[dict[str, Any]] = []

    def date_input(value: dict[str, Any]) -> Sequence[dict[str, Any]]:
        inputs.append(value)
        return [slim]

    provider, _ = build_provider(
        plugin_type,
        router(
            studio_search=lambda term: [{"id": studio_id, "name": studio_name}],
            date_input=date_input,
            detail={"s1": slim},
        ),
    )
    metadata = await provider.fetch(SearchQuery(number))

    assert metadata is not None
    assert inputs[0]["studios"] == {"value": [studio_id], "modifier": "INCLUDES"}


@pytest.mark.asyncio
async def test_western_prefix_search_is_bounded_when_nothing_matches(plugin_type: type[FilmSourcePlugin]) -> None:
    """所有前缀都解析不到片商时退回当天全量, 检索次数有上限."""
    slim = scene("s1", title="Neon Beach", studio="Woodman Casting X", release_date="2024-10-15")
    terms: list[str] = []

    def studio_search(term: str) -> Sequence[dict[str, Any]]:
        terms.append(term)
        return [{"id": "st-noise", "name": "Woodman"}]

    provider, _ = build_provider(
        plugin_type,
        router(studio_search=studio_search, date_scenes=lambda value: [slim], detail={"s1": slim}),
    )
    metadata = await provider.fetch(SearchQuery("Woodmancastingx.24.10.15"))

    assert metadata is not None
    assert len(terms) == 12
    assert terms[0] == "Woodmancastingx"

    candidates = [
        scene("s1", title="Neon Beach", studio="Blacked Raw"),
        scene("s2", title="Anal After Hours", studio="Blacked Raw"),
    ]
    detail = {"s1": scene("s1", title="Neon Beach", studio="Blacked Raw")}
    provider, _ = build_provider(plugin_type, router(date_scenes=lambda value: candidates, detail=detail))

    assert await provider.fetch(SearchQuery("Blackedraw.24.10.15")) is None
    hit = await provider.fetch(SearchQuery("Blackedraw.24.10.15", file_path="Blacked.Raw.24.10.15.Neon.Beach.mp4"))
    assert hit is not None
    assert hit.external_id == "s1"


@pytest.mark.asyncio
async def test_western_falls_back_to_title_when_studio_differs(plugin_type: type[FilmSourcePlugin]) -> None:
    """文件名写 Blacked.Raw 而站内片商是 Blacked 时, 以标题词元确认."""
    slim = scene("s1", title="Neon Beach", studio="Blacked")
    detail = {"s1": scene("s1", title="Neon Beach", studio="Blacked")}
    provider, _ = build_provider(plugin_type, router(date_scenes=lambda value: [slim], detail=detail))

    assert await provider.fetch(SearchQuery("Blackedraw.24.10.15")) is None
    hit = await provider.fetch(SearchQuery("Blackedraw.24.10.15", file_path="Blacked.Raw.24.10.15.Neon.Beach.mp4"))
    assert hit is not None
    assert hit.external_id == "s1"


@pytest.mark.asyncio
async def test_uncensored_date_family_uses_studio_and_code(plugin_type: type[FilmSourcePlugin]) -> None:
    payload = scene("s1", title="082815_343", code="082815_343", studio="Caribbeancom")
    queried_studios: list[Sequence[str]] = []

    def studio_code(value: str, ids: Sequence[str]) -> Sequence[dict[str, Any]]:
        queried_studios.append(ids)
        return [payload] if value == "082815" else []

    provider, _ = build_provider(
        plugin_type,
        router(studio_code=studio_code, studios={"Caribbeancom": "carib"}),
    )
    metadata = await provider.fetch(SearchQuery("CARIBBEANCOM-082815"))

    assert metadata is not None
    assert metadata.external_id == "s1"
    assert queried_studios == [["carib"]]


@pytest.mark.asyncio
async def test_date_family_accepts_dash_separator(plugin_type: type[FilmSourcePlugin]) -> None:
    """pacopacomama 的站内编号同时存在 ``091424-100`` 与 ``060124_100`` 两种写法."""
    payload = scene("s1", title="Filled with Sex", code="091424-100", studio="pacopacomama")
    keys: list[str] = []

    def studio_code(value: str, ids: Sequence[str]) -> Sequence[dict[str, Any]]:
        keys.append(value)
        return [payload] if value == "091424" else []

    provider, _ = build_provider(plugin_type, router(studio_code=studio_code, studios={"pacopacomama": "paco"}))
    metadata = await provider.fetch(SearchQuery("PACOPACOMAMA-091424"))

    assert metadata is not None
    assert keys == ["091424"]


@pytest.mark.asyncio
async def test_kin8_family_zero_pads_the_code(plugin_type: type[FilmSourcePlugin]) -> None:
    payload = scene("s1", title="Some Title", code="0236", studio="kin8tengoku")
    keys: list[str] = []

    def studio_code(value: str, ids: Sequence[str]) -> Sequence[dict[str, Any]]:
        keys.append(value)
        return [payload] if value == "0236" else []

    provider, _ = build_provider(plugin_type, router(studio_code=studio_code, studios={"kin8tengoku": "kin8"}))
    metadata = await provider.fetch(SearchQuery("KIN8-236"))

    assert metadata is not None
    assert keys == ["0236"]


@pytest.mark.asyncio
async def test_family_code_with_other_studio_is_rejected(plugin_type: type[FilmSourcePlugin]) -> None:
    """服务端已按片商过滤, 客户端仍核对一次, 避免命中同编号的其它片商条目."""
    payload = scene("s1", title="0236", code="0236", studio="Czech Hitchhikers")
    provider, _ = build_provider(
        plugin_type,
        router(studio_code=lambda value, ids: [payload], studios={"kin8tengoku": "kin8"}),
    )

    assert await provider.fetch(SearchQuery("KIN8-0236")) is None


@pytest.mark.asyncio
async def test_fingerprint_hit_skips_number_search(plugin_type: type[FilmSourcePlugin]) -> None:
    payload = scene("s1", title="Hashed", code="ZZZ-999", studio="Studio")
    provider, http = build_provider(
        plugin_type,
        router(fingerprints=[[payload]], code=lambda value: []),
    )

    metadata = await provider.fetch(SearchQuery("SSIS-001", file_hash="abc123"))

    assert metadata is not None
    assert metadata.external_id == "s1"
    assert all("queryScenes" not in cast(str, call["query"]) for call in http.calls)
    assert http.calls[0]["variables"] == {"fingerprints": [[{"hash": "abc123", "algorithm": "OSHASH"}]]}


@pytest.mark.asyncio
async def test_graphql_errors_become_api_error(plugin_type: type[FilmSourcePlugin]) -> None:
    provider, _ = build_provider(plugin_type, router(errors=[{"message": "bad query"}]))

    with pytest.raises(SourceError) as excinfo:
        await provider.fetch(SearchQuery("SSIS-001"))
    assert excinfo.value.reason is FailureReason.API_ERROR
    assert excinfo.value.detail == "bad query"


@pytest.mark.asyncio
async def test_unauthorized_key_becomes_login_required(plugin_type: type[FilmSourcePlugin]) -> None:
    failure = RequestFailure(kind=FailureKind.HTTP_STATUS, message="unauthorized", status=401)
    provider, _ = build_provider(plugin_type, router(raise_error=RequestError("https://stashdb.org/graphql", failure)))

    with pytest.raises(SourceError) as excinfo:
        await provider.fetch(SearchQuery("SSIS-001"))
    assert excinfo.value.reason is FailureReason.LOGIN_REQUIRED
    assert excinfo.value.http_status == 401


@pytest.mark.asyncio
async def test_connectivity_probes_me(plugin_type: type[FilmSourcePlugin]) -> None:
    provider, http = build_provider(plugin_type, router())
    outcome = await provider.check_connectivity()
    assert outcome is not None
    assert outcome.status == "ok"
    assert "me" in cast(str, http.calls[0]["query"])


@pytest.mark.parametrize(
    ("found", "query", "expected"),
    [
        pytest.param("SSIS-001", "SSIS-001", "EXACT", id="identical"),
        pytest.param("300-MIUM-665", "300MIUM-665", "EXACT", id="separator-differs"),
        pytest.param("MIUM-665", "300MIUM-665", "WITHOUT_LEADING_DIGITS", id="series-code-omitted"),
        pytest.param("FC2-PPV-1265483", "FC2-1265483", "EXACT", id="fc2-ppv-affix"),
        pytest.param("1265483", "FC2-1265483", "NONE", id="bare-id-is-not-a-number"),
        pytest.param("Blackedraw.24.10.15", "Blackedraw.24.10.15", "EXACT", id="western-identical"),
        pytest.param("Blacked.24.10.15", "Blackedraw.24.10.15", "NONE", id="western-studio-differs"),
        pytest.param("ABF-375", "ABF-35", "NONE", id="prefix-is-not-equality"),
        pytest.param("0712250-01", "071225-001", "NONE", id="dash-layout-differs"),
        pytest.param("", "SSIS-001", "NONE", id="missing-side"),
    ],
)
def test_number_match(plugin_module: ModuleType, found: str, query: str, expected: str) -> None:
    match = plugin_module._number_match(found, query)
    assert match.name == expected


@pytest.mark.parametrize(
    ("number", "variants"),
    [
        pytest.param("SSIS-001", ("SSIS-001",), id="plain"),
        pytest.param("300MIUM-665", ("300MIUM-665", "MIUM-665"), id="leading-digits"),
        pytest.param("FC2-PPV-1265483", ("FC2-PPV-1265483", "1265483"), id="fc2"),
    ],
)
def test_code_variants(plugin_module: ModuleType, number: str, variants: tuple[str, ...]) -> None:
    assert plugin_module._code_variants(number) == variants


@pytest.mark.parametrize(
    ("number", "studio", "release"),
    [
        pytest.param("Blackedraw.24.10.15", "blackedraw", "2024-10-15", id="two-digit-year"),
        pytest.param("Nubilefilms.2024.10.15", "nubilefilms", "2024-10-15", id="four-digit-year"),
        pytest.param("Broken.24.13.01", None, None, id="invalid-date"),
        pytest.param("SSIS-001", None, None, id="not-western"),
    ],
)
def test_parse_western(plugin_module: ModuleType, number: str, studio: str | None, release: str | None) -> None:
    parsed = plugin_module._parse_western(number)
    if studio is None:
        assert parsed is None
        return
    assert parsed is not None
    assert (parsed.studio, parsed.date) == (studio, release)


@pytest.mark.parametrize(
    ("number", "kind", "code", "key"),
    [
        pytest.param("HEYZO-3626", "digits", "heyzo-3626", "3626", id="heyzo-prefixed"),
        pytest.param("HEYZO-3626", "digits", "3626", "3626", id="heyzo-bare"),
        pytest.param("KIN8-236", "kin8", "0236", "0236", id="kin8-padded"),
        pytest.param("CARIBBEANCOM-082815", "date", "082815_343", "082815", id="date-suffix"),
        pytest.param("CARIBBEANCOM-082815", "date", "0828", None, id="date-without-suffix"),
        pytest.param("PACOPACOMAMA-091424", "date", "091424-100", "091424", id="date-dash-suffix"),
        pytest.param("HOT-N0752", "literal", "n0752", "n0752", id="literal"),
    ],
)
def test_family_code_key(plugin_module: ModuleType, number: str, kind: str, code: str, key: str | None) -> None:
    family = next(family for family in plugin_module._FAMILIES if family.kind == kind)
    assert plugin_module._family_code_key(family, code) == key
