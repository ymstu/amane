import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Menu,
  Modal,
  Skeleton,
  Stack,
  Table,
  Text,
  Tooltip,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { IconAlertCircleFilled, IconTrashFilled } from "@tabler/icons-react";
import {
  IconCrop,
  IconFileOff,
  IconGitMerge,
  IconLockOpen,
  IconPhotoOff,
  IconRefresh,
  IconCheckFilled,
  IconDotsFilled,
  IconExternalLinkFilled,
  IconFoldersFilled,
  IconLockFilled,
  IconPencilFilled,
  IconPlayerPlayFilled,
  IconStarFilled,
  IconXFilled,
} from "@/components/icons/solid";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import {
  batchMetadataMutation,
  batchMetadataUserTagsMutation,
  createUserTagsMutation,
  deleteMetadataMutation,
  getActorOptions,
  getMetadataOptions,
  getMetadataQueryKey,
  listFacetsOptions,
  listFacetsQueryKey,
  listLibrariesOptions,
  listMetadataQueryKey,
  listPlaybackSourcesOptions,
  setMetadataLocksMutation,
  submitTaskMutation,
  updateMetadataMutation,
} from "@/client/@tanstack/react-query.gen";
import { getMetadataSchema } from "@/client/sdk.gen";
import type { LibraryResponse, MetadataField, MetadataResponse } from "@/client/types.gen";
import { HintedActionIcon } from "@/components/common/hinted-action-icon";
import { CommentSection } from "@/components/media/comment-section";
import { FacetBadge } from "@/components/media/facet-badge";
import { FanartLightbox, FanartStrip } from "@/components/media/fanart-lightbox";
import { LockChip, LockToggle, type LockProps } from "@/components/media/field-lock";
import { FilePhaseBadges, FilePhaseOverlay } from "@/components/media/file-phase-badges";
import { MagnetLinks } from "@/components/media/magnet-links";
import { PlaybackPanel } from "@/components/media/playback-panel";
import type { SeekRequest } from "@/components/media/playback-player";
import { LazyPlaybackPlayer } from "@/components/media/playback-player-lazy";
import { PosterCropDialog } from "@/components/media/poster-crop-dialog";
import { ProxyImage } from "@/components/media/proxy-image";
import { UserTagActions } from "@/components/media/user-tag-add";
import { VrBadge } from "@/components/media/vr-badge";
import { MergeDialog } from "@/components/metadata/merge-dialog";
import { type JSONSchemaObject, resolveSchema } from "@/components/schema-form/schema";
import { SchemaForm } from "@/components/schema-form/schema-form";
import { extractErrorMessage } from "@/lib/api-error";
import { confirm } from "@/lib/confirm";
import { USER_TAG_FACET_LIST } from "@/lib/facets";
import { FIELD_LABEL_KEY, LOCKABLE_FIELDS } from "@/lib/media/metadata-fields";
import { formatFileSize, proxyImageUrl } from "@/lib/utils";
import classes from "./meta-detail.module.css";

/**
 * `t` 是评论时间戳跳转的目标秒数: 写进地址栏以便分享与刷新后定位, 因此可以非整数以外的任何值
 * 都按未提供处理.
 */
const metaDetailSearchSchema = z.object({
  t: z.coerce.number().int().min(0).optional().catch(undefined),
});

export const Route = createFileRoute("/meta/$metadataId")({
  validateSearch: metaDetailSearchSchema,
  component: TitleDetailPage,
});

/** 演职员头像的请求上限: 条目的演员可能很多, 只为横条里看得见的几位取头像. */
const CAST_AVATAR_LIMIT = 8;

/** 演员档案在页内停留期间不必重取. */
const CAST_PROFILE_STALE_MS = 5 * 60 * 1000;

type CastEntry = {
  name: string;
  id: number | null;
};

function formatRuntime(minutes?: number | null): string | null {
  if (!minutes) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/**
 * 背景图取第一张真实剧照; 来源记录按站点分组, 值可能是数组或单张地址.
 * 没有剧照时退回封面, 都没有时调用方使用中性渐变.
 */
function firstImageUrl(record: Record<string, unknown> | undefined): string | null {
  if (!record) return null;
  for (const value of Object.values(record)) {
    if (typeof value === "string" && value.length > 0) return value;
    if (Array.isArray(value)) {
      const list: unknown[] = value;
      const found = list.find(
        (entry): entry is string => typeof entry === "string" && entry.length > 0,
      );
      if (found) return found;
    }
  }
  return null;
}

/**
 * 预告片地址的媒体类型.
 * 来源给出的地址大多是直链 MP4, 少数是 HLS 播放列表. 判据只取路径后缀, 并且偏向直链: 误判为 HLS 会把可以
 * 直接播放的地址交给 hls.js (经 XHR 取分片, 需要上游允许跨源), 漏判在 Android 与 iOS 上仍由内核原生播放.
 */
function trailerKind(url: string): "video" | "hls" {
  try {
    return new URL(url).pathname.toLowerCase().endsWith(".m3u8") ? "hls" : "video";
  } catch {
    // 地址不能解析时按直链处理.
    return "video";
  }
}

/** 演职员头像: 取不到档案或加载失败时退回姓名首字, 不留破图. */
function CastAvatar({ url, name }: { url: string | undefined; name: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className={classes.castAvatar}>
      {url && !broken ? (
        <ProxyImage
          src={url}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            display: "block",
          }}
          placeholder={<span aria-hidden />}
        />
      ) : (
        <span aria-hidden>{name.slice(0, 1)}</span>
      )}
    </span>
  );
}

/** 正文面板: 标题行 + 可滚动的表格或内容, 不在面板内再套带边框的面板. */
function Panel({
  title,
  aside,
  children,
}: {
  title: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="am-panel">
      <header className="am-panel-head">
        <span className={classes.panelTitle}>{title}</span>
        {aside != null && <div className={classes.panelAside}>{aside}</div>}
      </header>
      <div className={classes.panelBody}>{children}</div>
    </section>
  );
}

/** 信息卡的一行: 键左、值右, 锁开关紧跟键. */
function InfoRow({
  label,
  value,
  lock,
}: {
  label: string;
  value: ReactNode;
  lock?: LockProps<MetadataField>;
}) {
  return (
    <div className={classes.infoRow}>
      <span className={classes.infoKey}>
        <span>{label}</span>
        {lock && <LockToggle {...lock} />}
      </span>
      <span className={classes.infoValue}>{value}</span>
    </div>
  );
}

/** 空态: 1px 图标 + 一句说明 + 至多一个动作, 不放插画. */
function EmptyState({
  icon,
  text,
  hint,
  action,
}: {
  icon: ReactNode;
  text: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className={classes.empty}>
      <span className={classes.emptyIcon}>{icon}</span>
      <p className={classes.emptyText}>{text}</p>
      {hint && <p className={classes.emptyHint}>{hint}</p>}
      {action}
    </div>
  );
}

/** 加载态: 与正文同构的骨架, 避免内容到达时整页跳动. */
function DetailSkeleton() {
  return (
    <div className={classes.page}>
      <div className={classes.hero} data-empty="true">
        <div className={classes.heroContent}>
          <div className={classes.heroInner}>
            <Skeleton height={315} radius={14} />
            <Stack gap="sm" style={{ minWidth: 0 }}>
              <Skeleton height={10} width={120} radius="sm" />
              <Skeleton height={32} width="78%" radius="sm" />
              <Skeleton height={16} width="38%" radius="sm" />
              <Skeleton height={12} width="60%" radius="sm" />
              <Skeleton height={28} width="52%" radius="sm" />
            </Stack>
          </div>
        </div>
      </div>
      <div className={classes.body}>
        <Stack gap={18}>
          <Skeleton height={196} radius="lg" />
          <Skeleton height={240} radius="lg" />
        </Stack>
        <Stack gap={18}>
          <Skeleton height={300} radius="lg" />
        </Stack>
      </div>
    </div>
  );
}

function TitleDetailPage() {
  const { metadataId } = Route.useParams();
  const { t } = useTranslation(["metadata", "library", "common"]);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [editOpen, setEditOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [cropOpen, setCropOpen] = useState(false);
  const [coverLightboxOpen, coverLightbox] = useDisclosure(false);
  const [playingTrailer, setPlayingTrailer] = useState(false);
  // 播放失败的预告片地址: 只对该地址有效, 记录之外 (条目切换或重新刮削换了地址) 一律不算失败.
  const [failedTrailerUrl, setFailedTrailerUrl] = useState<string | null>(null);
  const [thumbBroken, setThumbBroken] = useState(false);
  const [posterBroken, setPosterBroken] = useState(false);
  // 评论时间戳的跳转: 本地请求负责即时响应 (同一秒连点也要重新触发), 地址栏的 `t` 负责分享与刷新定位.
  const [seekRequest, setSeekRequest] = useState<SeekRequest | null>(null);
  const [canSeek, setCanSeek] = useState(false);
  const seekFromUrlRef = useRef<number | null>(null);
  // 跳转请求在处理之后会被清空, 因此 nonce 不能取自请求本身: 每次都从 1 重新计数时, 播放器会把
  // 新请求当成已处理的那一条而忽略. 计数只增不减, 见 `SeekRequest`.
  const seekNonceRef = useRef(0);
  const playerRef = useRef<HTMLDivElement>(null);
  const { t: urlSeekSeconds } = Route.useSearch();

  useEffect(() => {
    if (urlSeekSeconds == null || seekFromUrlRef.current === urlSeekSeconds) {
      return;
    }
    seekFromUrlRef.current = urlSeekSeconds;
    seekNonceRef.current += 1;
    setSeekRequest({ seconds: urlSeekSeconds, nonce: seekNonceRef.current });
  }, [urlSeekSeconds]);

  const requestSeek = useCallback(
    (seconds: number) => {
      seekFromUrlRef.current = seconds;
      seekNonceRef.current += 1;
      setSeekRequest({ seconds, nonce: seekNonceRef.current });
      // replace: 时间戳是定位而不是导航, 不该在历史里堆一串记录.
      // resetScroll: 路由默认在位置提交后把页面滚动到顶部, 与定位的语义冲突; 滚动由播放器按需调整.
      void navigate({
        to: "/meta/$metadataId",
        params: { metadataId },
        search: (prev) => ({ ...prev, t: seconds }),
        replace: true,
        resetScroll: false,
      });
    },
    [metadataId, navigate],
  );

  const scrollToPlayer = useCallback(() => {
    playerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const id = Number(metadataId);
  const validId = Number.isInteger(id) && id > 0;
  const [prevId, setPrevId] = useState(id);
  if (id !== prevId) {
    setPrevId(id);
    setPlayingTrailer(false);
    setThumbBroken(false);
    setPosterBroken(false);
  }

  const { data, isLoading, isError } = useQuery({
    ...getMetadataOptions({ path: { metadata_id: id } }),
    enabled: validId,
  });

  const invalidateDetail = () => {
    void queryClient.invalidateQueries({
      queryKey: getMetadataQueryKey({ path: { metadata_id: id } }),
    });
  };

  const scrapeMutation = useMutation({
    ...submitTaskMutation(),
    onSuccess: () => {
      notifications.show({ message: t("common:toast.scrapeStarted"), color: "blue" });
      void queryClient.invalidateQueries({ queryKey: listMetadataQueryKey() });
    },
    onError: (err) =>
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      }),
  });

  const deleteMutation = useMutation({
    ...deleteMetadataMutation(),
    onSuccess: () => {
      notifications.show({ message: t("common:toast.metadataDeleted"), color: "blue" });
      void queryClient.invalidateQueries({ queryKey: listMetadataQueryKey() });
      void navigate({ to: "/meta" });
    },
    onError: (err) =>
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      }),
  });

  async function handleDelete() {
    const ok = await confirm({
      title: t("common:actions.delete"),
      message: t("confirmDelete", { id }),
      confirmLabel: t("common:actions.delete"),
    });
    if (!ok) return;
    deleteMutation.mutate({ path: { metadata_id: id } });
  }

  const { data: userTagOptions } = useQuery(listFacetsOptions(USER_TAG_FACET_LIST));
  const { data: rawSchema } = useQuery({
    queryKey: ["metadata-schema"],
    queryFn: async () => {
      const { data: schemaData } = await getMetadataSchema();
      // OpenAPI schema 运行时对象 → Schema 表单内部类型.
      return schemaData as JSONSchemaObject;
    },
  });
  const editSchema = useMemo(
    () => (rawSchema ? resolveSchema(rawSchema, rawSchema) : null),
    [rawSchema],
  );

  const updateMutation = useMutation({
    ...updateMetadataMutation(),
    onSuccess: () => {
      notifications.show({ message: t("common:toast.metadataUpdated"), color: "blue" });
      setEditOpen(false);
      invalidateDetail();
      void queryClient.invalidateQueries({ queryKey: listMetadataQueryKey() });
    },
    onError: (err) =>
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      }),
  });

  const ensureTagsMutation = useMutation(createUserTagsMutation());
  const applyTagsMutation = useMutation(batchMetadataUserTagsMutation());

  const favoriteMutation = useMutation({
    ...batchMetadataMutation(),
    onSuccess: () => {
      invalidateDetail();
      void queryClient.invalidateQueries({ queryKey: listMetadataQueryKey() });
    },
    onError: (err) =>
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      }),
  });

  const [pendingLock, setPendingLock] = useState<MetadataField | null>(null);
  const [lockTarget, setLockTarget] = useState<{ id: number; fields: MetadataField[] } | null>(
    null,
  );
  // 锁写入串行化: 在途点击合并为最后目标, 结算后补发.
  const queuedLocksRef = useRef<{ id: number; fields: MetadataField[] } | null>(null);
  const lockMutation = useMutation({
    ...setMetadataLocksMutation(),
    onSuccess: async (_data, variables) => {
      // 失效按本次请求的条目; 等重取完成再撤销乐观显示, 避免图标回退翻转.
      await queryClient.invalidateQueries({
        queryKey: getMetadataQueryKey({ path: { metadata_id: variables.path.metadata_id } }),
      });
    },
    onError: (err) => {
      queuedLocksRef.current = null;
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      });
    },
    onSettled: () => {
      const queued = queuedLocksRef.current;
      queuedLocksRef.current = null;
      if (queued) {
        // 条目已切换时按原条目补发.
        lockMutation.mutate({ path: { metadata_id: queued.id }, body: { fields: queued.fields } });
        return;
      }
      setPendingLock(null);
      setLockTarget(null);
    },
  });
  const serverLockedFields = useMemo(
    () => new Set<MetadataField>(data?.metadata.locked_fields ?? []),
    [data?.metadata.locked_fields],
  );
  // 乐观显示目标集合; 在途状态不扩散到其它锁控件.
  const lockedFields = useMemo(
    () =>
      lockTarget && lockTarget.id === id
        ? new Set<MetadataField>(lockTarget.fields)
        : serverLockedFields,
    [lockTarget, id, serverLockedFields],
  );

  // 演职员横条的头像来自演员档案; 只取有 id 的前几位, 其余保留姓名与首字占位.
  const castEntries = useMemo<CastEntry[]>(() => {
    const names = data?.metadata.actors ?? [];
    const ids = data?.actor_ids ?? {};
    return names.map((name) => {
      const raw = ids[name];
      return { name, id: typeof raw === "number" ? raw : null };
    });
  }, [data]);
  const castWithIds = useMemo(
    () =>
      castEntries
        .flatMap((entry) => (entry.id == null ? [] : [{ name: entry.name, id: entry.id }]))
        .slice(0, CAST_AVATAR_LIMIT),
    [castEntries],
  );
  const castProfiles = useQueries({
    queries: castWithIds.map((actor) => ({
      ...getActorOptions({ path: { actor_id: actor.id } }),
      staleTime: CAST_PROFILE_STALE_MS,
    })),
  });
  const avatarById = new Map<number, string>();
  castWithIds.forEach((actor, index) => {
    const image = castProfiles[index]?.data?.image_urls?.[0];
    if (image) avatarById.set(actor.id, image);
  });

  const backgroundSrc = useMemo(() => {
    if (!data) return null;
    const metadata = data.metadata;
    return (
      firstImageUrl(metadata.extrafanart_urls) ??
      metadata.thumb_urls?.[0] ??
      metadata.thumb_url ??
      null
    );
  }, [data]);

  const { data: librariesData, isPending: librariesPending } = useQuery(listLibrariesOptions());
  const { data: playbackSources, isPending: playbackSourcesPending } = useQuery(
    listPlaybackSourcesOptions(),
  );

  async function handleAddTags(selection: { tagIds: number[]; createNames: string[] }) {
    const names = [
      ...new Set(
        selection.createNames.map((name) => name.trim()).filter((name) => name.length > 0),
      ),
    ];
    if (selection.tagIds.length === 0 && names.length === 0) return;
    try {
      // 新建与挂载各一次请求: 名称 → id 由批量创建端点取回, 已存在的名称直接复用
      let createdIds: number[] = [];
      let created = 0;
      if (names.length > 0) {
        const ensured = await ensureTagsMutation.mutateAsync({ body: { names } });
        createdIds = ensured.items.map((tag) => tag.id);
        created = ensured.created;
        // 标签此刻已落库; created 为 0 也可能是别人刚建的同名行落在候选之外, 故一律重取
        void queryClient.invalidateQueries({ queryKey: listFacetsQueryKey(USER_TAG_FACET_LIST) });
      }
      await applyTagsMutation.mutateAsync({
        body: { ids: [id], user_tag_ids: [...selection.tagIds, ...createdIds], action: "attach" },
      });
      notifications.show({
        message: created > 0 ? t("common:toast.userTagCreated") : t("common:toast.userTagAttached"),
        color: "blue",
      });
      invalidateDetail();
    } catch (err) {
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      });
    }
  }

  async function handleDetachTags(tagIds: number[]) {
    if (tagIds.length === 0) return;
    try {
      await applyTagsMutation.mutateAsync({
        body: { ids: [id], user_tag_ids: tagIds, action: "detach" },
      });
      notifications.show({ message: t("common:toast.userTagDetached"), color: "blue" });
      invalidateDetail();
    } catch (err) {
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      });
    }
  }

  if (!validId) {
    return (
      <div className={classes.state}>
        <IconAlertCircleFilled size={22} color="var(--am-text-3)" aria-hidden />
        <p className={classes.stateText}>{t("invalidId")}</p>
        <Button variant="default" onClick={() => void navigate({ to: "/meta" })}>
          {t("detail.backToLibrary")}
        </Button>
      </div>
    );
  }

  if (isLoading) {
    return <DetailSkeleton />;
  }

  if (isError || !data) {
    return (
      <div className={classes.state}>
        <IconAlertCircleFilled size={22} color="var(--am-text-3)" aria-hidden />
        <p className={classes.stateText}>{t("notFound")}</p>
        <Button variant="default" onClick={() => void navigate({ to: "/meta" })}>
          {t("detail.backToLibrary")}
        </Button>
      </div>
    );
  }

  const item: MetadataResponse = data.metadata;
  const magnets = data.magnets ?? [];
  // 详情只展示一张主图: 优先横版封面 (thumb), 失败或不存在时回退竖版海报.
  const thumbSrc = item.thumb_url ?? item.thumb_urls?.[0] ?? null;
  const posterSrc = item.poster_url ?? item.poster_urls?.[0] ?? null;
  const coverSrc =
    thumbSrc && !thumbBroken ? thumbSrc : posterSrc && !posterBroken ? posterSrc : null;
  const coverUrl = proxyImageUrl(coverSrc);
  const coverFailed = Boolean((thumbSrc || posterSrc) && !coverUrl);
  const backgroundUrl = proxyImageUrl(backgroundSrc);
  // 取成局部量, 供播放分支在回调里引用 (属性访问的收窄不进闭包).
  const trailerUrl = item.trailer_url ?? null;
  const hasExtrafanart = item.extrafanart && item.extrafanart.length > 0;
  const runtime = formatRuntime(item.runtime);
  const allLocked = LOCKABLE_FIELDS.every((field) => lockedFields.has(field));
  const displayTitle = item.title && item.title !== item.number ? item.title : null;
  const contentTypeLabel = t(`search.contentTypes.${item.content_type}`);
  const sourceEntries = Object.entries(item.source_urls ?? {}).flatMap(([site, raw]) =>
    typeof raw === "string" && /^https?:\/\//i.test(raw) ? [{ site, url: raw }] : [],
  );
  const metaBits = [
    item.release ? { text: item.release, mono: true } : null,
    runtime ? { text: runtime, mono: true } : null,
    item.studio ? { text: item.studio, mono: false } : null,
    item.series ? { text: item.series, mono: false } : null,
  ].filter((bit): bit is { text: string; mono: boolean } => bit != null);

  const libraryIds = [...new Set(data.files.map((file) => file.library_id))];
  const librariesById = new Map<number, LibraryResponse>(
    (librariesData?.items ?? []).map((library) => [library.id, library]),
  );
  const totalFileSize = data.files.reduce((sum, file) => sum + (file.size ?? 0), 0);
  const playbackSourceCount = playbackSources?.items?.length ?? 0;
  const canPlay = data.files.length > 0 || playbackSourceCount > 0;
  const playbackEmpty = playbackSources != null && playbackSourceCount === 0;

  function applyLocks(fields: readonly MetadataField[], pending: MetadataField | null = null) {
    const target = [...fields];
    setPendingLock(pending);
    setLockTarget({ id, fields: target });
    if (lockMutation.isPending) {
      queuedLocksRef.current = { id, fields: target };
      return;
    }
    lockMutation.mutate({ path: { metadata_id: id }, body: { fields: target } });
  }

  function toggleLock(field: MetadataField) {
    const next = new Set(lockedFields);
    if (next.has(field)) {
      next.delete(field);
    } else {
      next.add(field);
    }
    applyLocks(
      LOCKABLE_FIELDS.filter((candidate) => next.has(candidate)),
      field,
    );
  }

  const lockProps = (field: MetadataField): LockProps<MetadataField> => ({
    field,
    locked: lockedFields.has(field),
    busy: pendingLock === field,
    onToggleLock: toggleLock,
  });

  function handleCoverError() {
    if (coverSrc && coverSrc === thumbSrc) {
      setThumbBroken(true);
      return;
    }
    if (coverSrc && coverSrc === posterSrc) {
      setPosterBroken(true);
    }
  }

  // 失败记录按地址判定, 因此重新打开同一个地址时必须清除, 否则会直接显示上次的提示.
  function openTrailer() {
    setFailedTrailerUrl(null);
    setPlayingTrailer(true);
  }

  const trailerPlayButton =
    trailerUrl != null ? (
      <ActionIcon
        variant="filled"
        color="dark"
        radius="xl"
        size={56}
        aria-label={t("detail.playTrailer")}
        onClick={openTrailer}
        style={{
          position: "absolute",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          opacity: 0.88,
          zIndex: 1,
        }}
      >
        <IconPlayerPlayFilled size={28} />
      </ActionIcon>
    ) : null;

  return (
    <div className={classes.page}>
      {/* 详情 Hero: 全幅背景图压暗, 左 16:9 封面, 右侧标识与演职员; 无背景图时用中性渐变. */}
      <div className={classes.hero} data-empty={backgroundUrl ? undefined : "true"}>
        <div
          className={classes.heroBg}
          style={backgroundUrl ? { backgroundImage: `url("${backgroundUrl}")` } : undefined}
          aria-hidden
        />
        <div className={classes.heroScrim} aria-hidden />

        <div className={classes.heroContent}>
          <div className={classes.heroInner}>
            <div className={classes.coverCol}>
              <div className={classes.coverBox}>
                {coverUrl && (
                  <ProxyImage
                    key={coverUrl}
                    src={coverUrl}
                    alt={playingTrailer ? "" : item.number}
                    referrerPolicy="no-referrer"
                    aria-hidden={playingTrailer}
                    onError={handleCoverError}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      display: "block",
                      // 播放时保留原图占位, 避免切换到 video 后比例跳变.
                      visibility: playingTrailer ? "hidden" : "visible",
                    }}
                    placeholder={<div style={{ width: "100%", height: "100%" }} aria-hidden />}
                  />
                )}
                {!playingTrailer && <FilePhaseOverlay phase={item.file_phase} />}

                {playingTrailer && trailerUrl != null ? (
                  <>
                    {/* 绝对定位铺满封面所在的盒子: 盒子的高度由封面撑住, 播放器不能改写它.
                        失败提示与点播面板同形: 播放器不渲染, 黑底给出说明. */}
                    <div style={{ position: "absolute", inset: 0, background: "#000" }}>
                      {failedTrailerUrl === trailerUrl ? (
                        <div
                          style={{
                            height: "100%",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            padding: 16,
                          }}
                        >
                          <Alert color="red" variant="light" maw={520}>
                            <Text size="sm">{t("detail.trailerFailed")}</Text>
                          </Alert>
                        </div>
                      ) : (
                        <Suspense fallback={<Skeleton height="100%" />}>
                          <LazyPlaybackPlayer
                            key={trailerUrl}
                            href={trailerUrl}
                            kind={trailerKind(trailerUrl)}
                            seekable
                            autoPlay
                            onFailed={() => setFailedTrailerUrl(trailerUrl)}
                          />
                        </Suspense>
                      )}
                    </div>
                    <ActionIcon
                      variant="filled"
                      color="dark"
                      radius="xl"
                      size="sm"
                      aria-label={t("detail.closeTrailer")}
                      onClick={() => setPlayingTrailer(false)}
                      style={{ position: "absolute", top: 8, right: 8, zIndex: 1 }}
                    >
                      <IconXFilled size={14} />
                    </ActionIcon>
                  </>
                ) : coverUrl ? (
                  <>
                    <button
                      type="button"
                      onClick={coverLightbox.open}
                      aria-label={item.number}
                      style={{
                        position: "absolute",
                        inset: 0,
                        padding: 0,
                        border: "none",
                        background: "none",
                        cursor: "zoom-in",
                      }}
                    />
                    {trailerPlayButton}
                  </>
                ) : (
                  <div className={classes.coverEmpty}>
                    <IconPhotoOff size={30} stroke={1.25} color="var(--am-text-3)" aria-hidden />
                    <Text size="sm" ff="monospace" c="dimmed" ta="center">
                      {item.number}
                    </Text>
                    {coverFailed && (
                      <Text size="xs" c="dimmed" ta="center">
                        {t("detail.coverUnavailable")}
                      </Text>
                    )}
                    {trailerUrl != null && (
                      <ActionIcon
                        variant="filled"
                        color="dark"
                        radius="xl"
                        size={44}
                        aria-label={t("detail.playTrailer")}
                        onClick={openTrailer}
                        style={{ opacity: 0.88 }}
                      >
                        <IconPlayerPlayFilled size={22} />
                      </ActionIcon>
                    )}
                  </div>
                )}
              </div>

              <Group gap={6} wrap="wrap" className={classes.coverTools}>
                <Tooltip label={t("detail.cropPoster.noThumb")} disabled={thumbSrc != null}>
                  <span>
                    <Button
                      size="compact-xs"
                      variant="subtle"
                      leftSection={<IconCrop size={13} />}
                      disabled={!thumbSrc}
                      onClick={() => setCropOpen(true)}
                    >
                      {t("detail.cropPoster.action")}
                    </Button>
                  </span>
                </Tooltip>
                <LockChip label={t("detail.fields.thumb")} {...lockProps("thumb_urls")} />
                <LockChip label={t("detail.fields.poster")} {...lockProps("poster_urls")} />
                <LockChip label={t("detail.fields.trailer")} {...lockProps("trailer_urls")} />
              </Group>
            </div>

            <div className={classes.infoCol}>
              <div className={classes.breadcrumb}>
                <Link to="/meta">{t("common:nav.meta")}</Link>
                <span aria-hidden>/</span>
                <span className={`am-mono ${classes.crumbNum}`}>{item.number}</span>
                <span aria-hidden>/</span>
                <span>{t("detail.entity")}</span>
              </div>

              <div className={classes.titleRow}>
                <h1 className={classes.title}>{displayTitle ?? item.number}</h1>
                <LockToggle {...lockProps("title")} />
              </div>

              <div className={classes.numberRow}>
                {displayTitle && <span className={classes.number}>{item.number}</span>}
                {item.score != null && (
                  <span className={classes.scoreTag}>
                    <IconStarFilled
                      size={10}
                      fill="currentColor"
                      color="currentColor"
                      aria-hidden
                    />
                    {item.score.toFixed(2)}
                  </span>
                )}
                <Badge size="xs" variant="light" color="gray">
                  {contentTypeLabel}
                </Badge>
                {item.vr && <VrBadge />}
              </div>

              {metaBits.length > 0 && (
                <div className={classes.metaLine}>
                  {metaBits.map((bit, index) => (
                    <span key={`${bit.text}-${index}`} className={bit.mono ? "am-mono" : undefined}>
                      {index > 0 && (
                        <span className={classes.sep} aria-hidden>
                          ·
                        </span>
                      )}
                      {bit.text}
                    </span>
                  ))}
                </div>
              )}

              {item.tags && item.tags.length > 0 && (
                <div className={classes.tagRow}>
                  {item.tags.map((tag) => (
                    <FacetBadge
                      key={tag}
                      kind="tag"
                      id={data.tag_ids?.[tag]}
                      name={tag}
                      size="xs"
                    />
                  ))}
                  <LockToggle {...lockProps("tags")} />
                </div>
              )}

              <div className={classes.castRow}>
                <span className={classes.castLabel}>{t("detail.cast")}</span>
                {castEntries.length === 0 ? (
                  <span className={classes.muted}>{t("detail.noCast")}</span>
                ) : (
                  <div className={classes.castList}>
                    {castEntries.map((entry) => {
                      const avatarUrl =
                        entry.id == null ? undefined : proxyImageUrl(avatarById.get(entry.id));
                      const inner = (
                        <>
                          <CastAvatar url={avatarUrl} name={entry.name} />
                          <span className={classes.castName}>{entry.name}</span>
                        </>
                      );
                      return entry.id == null ? (
                        <span key={entry.name} className={classes.castItem}>
                          {inner}
                        </span>
                      ) : (
                        <Link
                          key={entry.name}
                          to="/actors/$actorId"
                          params={{ actorId: String(entry.id) }}
                          className={classes.castItem}
                        >
                          {inner}
                        </Link>
                      );
                    })}
                    <span className={classes.castAll}>
                      {t("detail.castAll", { total: castEntries.length })}
                    </span>
                  </div>
                )}
                <LockToggle {...lockProps("actors")} />
              </div>
              <div className={classes.actionBar}>
                <Group gap="xs" wrap="wrap">
                  {canPlay && (
                    <Button
                      className={classes.primary}
                      leftSection={<IconPlayerPlayFilled size={15} />}
                      onClick={scrollToPlayer}
                    >
                      {t("detail.play")}
                    </Button>
                  )}
                  <Button
                    variant={item.is_favorite ? "light" : "default"}
                    color={item.is_favorite ? "yellow" : undefined}
                    leftSection={
                      <IconStarFilled size={14} fill={item.is_favorite ? "currentColor" : "none"} />
                    }
                    loading={favoriteMutation.isPending}
                    aria-pressed={item.is_favorite === true}
                    onClick={() =>
                      favoriteMutation.mutate({
                        body: {
                          ids: [id],
                          action: item.is_favorite ? "unfavorite" : "favorite",
                        },
                      })
                    }
                  >
                    {item.is_favorite ? t("favorite.remove") : t("favorite.add")}
                  </Button>
                  <Button
                    variant="default"
                    leftSection={<IconPencilFilled size={14} />}
                    onClick={() => setEditOpen(true)}
                  >
                    {t("common:actions.edit")}
                  </Button>
                  <Menu shadow="md" position="bottom-start">
                    <Menu.Target>
                      <Button
                        variant="default"
                        leftSection={<IconRefresh size={14} />}
                        loading={scrapeMutation.isPending}
                      >
                        {t("actions.scrape")}
                      </Button>
                    </Menu.Target>
                    <Menu.Dropdown>
                      <Menu.Item
                        onClick={() =>
                          scrapeMutation.mutate({ body: { type: "scrape", number: item.number } })
                        }
                      >
                        <Text size="sm">{t("common:actions.scrapeNormal")}</Text>
                        <Text size="xs" c="dimmed">
                          {t("common:actions.scrapeNormalDesc")}
                        </Text>
                      </Menu.Item>
                      <Menu.Item
                        onClick={() =>
                          scrapeMutation.mutate({
                            body: { type: "scrape", number: item.number, use_cache: [] },
                          })
                        }
                      >
                        <Text size="sm">{t("common:actions.scrapeForce")}</Text>
                        <Text size="xs" c="dimmed">
                          {t("common:actions.scrapeForceDesc")}
                        </Text>
                      </Menu.Item>
                    </Menu.Dropdown>
                  </Menu>
                  <Menu shadow="md" position="bottom-end">
                    <Menu.Target>
                      <Button variant="default" px={10} aria-label={t("detail.more")}>
                        <IconDotsFilled size={16} />
                      </Button>
                    </Menu.Target>
                    <Menu.Dropdown>
                      <Menu.Sub>
                        <Menu.Sub.Target>
                          <Menu.Sub.Item
                            leftSection={
                              allLocked ? <IconLockFilled size={14} /> : <IconLockOpen size={14} />
                            }
                          >
                            {t("lock.manage")}
                          </Menu.Sub.Item>
                        </Menu.Sub.Target>
                        <Menu.Sub.Dropdown>
                          <Menu.Item
                            onClick={() => applyLocks(allLocked ? [] : LOCKABLE_FIELDS)}
                            disabled={lockMutation.isPending}
                          >
                            {allLocked ? t("lock.clearAll") : t("lock.all")}
                          </Menu.Item>
                          <Menu.Divider />
                          {LOCKABLE_FIELDS.map((field) => (
                            <Menu.Item
                              key={field}
                              onClick={() => toggleLock(field)}
                              leftSection={
                                lockedFields.has(field) ? (
                                  <IconLockFilled size={14} />
                                ) : (
                                  <IconLockOpen size={14} />
                                )
                              }
                              rightSection={
                                lockedFields.has(field) ? <IconCheckFilled size={14} /> : undefined
                              }
                            >
                              {t(FIELD_LABEL_KEY[field])}
                            </Menu.Item>
                          ))}
                        </Menu.Sub.Dropdown>
                      </Menu.Sub>
                      <Menu.Divider />
                      <Menu.Item
                        leftSection={<IconGitMerge size={14} />}
                        onClick={() => setMergeOpen(true)}
                      >
                        {t("merge.title")}
                      </Menu.Item>
                      <Menu.Item
                        color="red"
                        leftSection={<IconTrashFilled size={14} />}
                        onClick={() => void handleDelete()}
                      >
                        {t("common:actions.delete")}
                      </Menu.Item>
                    </Menu.Dropdown>
                  </Menu>
                </Group>

                {item.score != null && (
                  <div className={classes.score}>
                    <IconStarFilled
                      size={18}
                      fill="var(--am-gold)"
                      color="var(--am-gold)"
                      aria-hidden
                    />
                    <span className={classes.scoreValue}>{item.score.toFixed(2)}</span>
                    <span className={classes.scoreLabel}>{t("detail.fields.score")}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className={classes.body}>
        <div className={classes.mainCol}>
          <Panel title={t("detail.about")} aside={<LockToggle {...lockProps("plot")} />}>
            {item.plot ? (
              <p className={classes.plot}>{item.plot}</p>
            ) : (
              <p className={classes.muted}>{t("detail.noPlot")}</p>
            )}
            <div className={classes.tagBlock}>
              <div className={classes.blockLabel}>{t("detail.userTags")}</div>
              <Group gap={6} align="center" wrap="wrap">
                {(data.user_tags ?? []).map((tag) => (
                  <FacetBadge key={tag.id} kind="user_tag" id={tag.id} name={tag.name} size="xs" />
                ))}
                <UserTagActions
                  attached={data.user_tags ?? []}
                  candidates={(userTagOptions?.items ?? []).filter(
                    (tag) => !(data.user_tags ?? []).some((attached) => attached.id === tag.id),
                  )}
                  onChoose={(selection) => void handleAddTags(selection)}
                  onDetach={(ids) => void handleDetachTags(ids)}
                  disabled={ensureTagsMutation.isPending || applyTagsMutation.isPending}
                />
              </Group>
            </div>
          </Panel>

          {magnets.length > 0 && (
            <Panel
              title={t("detail.magnets")}
              aside={<span className={classes.panelMeta}>{magnets.length}</span>}
            >
              <MagnetLinks magnets={magnets} />
            </Panel>
          )}

          <Panel
            title={t("detail.connections")}
            aside={
              <>
                {data.files.length > 0 && (
                  <span className={classes.panelMeta}>
                    {t("detail.filesSummary", {
                      count: data.files.length,
                      size: formatFileSize(totalFileSize),
                    })}
                  </span>
                )}
                {canPlay && (
                  <Button
                    size="compact-xs"
                    variant="subtle"
                    leftSection={<IconPlayerPlayFilled size={12} />}
                    onClick={scrollToPlayer}
                  >
                    {t("detail.play")}
                  </Button>
                )}
              </>
            }
          >
            {data.files.length === 0 ? (
              <EmptyState
                icon={<IconFileOff size={22} stroke={1.25} aria-hidden />}
                text={t("detail.noFiles")}
                action={
                  <Button
                    size="compact-xs"
                    variant="default"
                    onClick={() => void navigate({ to: "/libraries" })}
                  >
                    {t("detail.browseLibraries")}
                  </Button>
                }
              />
            ) : (
              <div className={classes.tableWrap}>
                <Table verticalSpacing={8} horizontalSpacing="sm" highlightOnHover>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>{t("detail.fileColumns.quality")}</Table.Th>
                      <Table.Th className={classes.sizeCell}>
                        {t("detail.fileColumns.size")}
                      </Table.Th>
                      <Table.Th>{t("detail.fileColumns.path")}</Table.Th>
                      <Table.Th>{t("detail.fileColumns.status")}</Table.Th>
                      <Table.Th className={classes.actionCell}>
                        {t("detail.fileColumns.actions")}
                      </Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {data.files.map((file) => (
                      <Table.Tr key={file.id}>
                        <Table.Td>
                          {file.definition ? (
                            <Badge size="xs" variant="light" color="blue">
                              {file.definition}
                            </Badge>
                          ) : (
                            <span className={classes.muted}>—</span>
                          )}
                        </Table.Td>
                        <Table.Td className={classes.sizeCell}>
                          <span className={classes.monoSmall}>{formatFileSize(file.size)}</span>
                        </Table.Td>
                        <Table.Td>
                          <span className={classes.pathCell} title={file.path}>
                            {file.path}
                          </span>
                        </Table.Td>
                        <Table.Td>
                          <Group gap={4} wrap="wrap">
                            <FilePhaseBadges phase={file} />
                            <Badge size="xs" variant="light" color="gray">
                              {t(`library:filters.${file.status}`)}
                            </Badge>
                          </Group>
                        </Table.Td>
                        <Table.Td className={classes.actionCell}>
                          {/* 逐文件的删除只在媒体库详情页做: 这里只把人送过去, 并按该文件的路径过滤列表. */}
                          <HintedActionIcon
                            variant="subtle"
                            size="sm"
                            label={t("detail.openInLibrary")}
                            onClick={() =>
                              void navigate({
                                to: "/libraries/$libraryId",
                                params: { libraryId: String(file.library_id) },
                                search: { q: file.path },
                              })
                            }
                          >
                            <IconFoldersFilled size={16} />
                          </HintedActionIcon>
                        </Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </div>
            )}
          </Panel>

          <div ref={playerRef} className={classes.playerAnchor}>
            {playbackSourcesPending ? (
              <Skeleton height={220} radius="lg" />
            ) : playbackEmpty ? (
              <Panel title={t("detail.playback")}>
                <EmptyState
                  icon={<IconPlayerPlayFilled size={22} stroke={1.25} aria-hidden />}
                  text={t("detail.playbackEmpty")}
                  hint={t("detail.playbackEmptyHint")}
                  action={
                    <Button
                      size="compact-xs"
                      variant="default"
                      onClick={() => void navigate({ to: "/plugins" })}
                    >
                      {t("detail.managePlugins")}
                    </Button>
                  }
                />
              </Panel>
            ) : (
              <PlaybackPanel
                metadataId={id}
                seekRequest={seekRequest}
                onSeekHandled={() => setSeekRequest(null)}
                onCanSeekChange={setCanSeek}
              />
            )}
          </div>

          <CommentSection
            metadataId={id}
            comments={data.comments ?? []}
            canSeek={canSeek}
            onSeek={requestSeek}
          />
        </div>

        <aside className={classes.sideCol}>
          <Panel title={t("detail.info")}>
            <div className={classes.infoList}>
              <InfoRow
                label={t("columns.number")}
                value={<span className={classes.monoValue}>{item.number}</span>}
              />
              <InfoRow label={t("search.contentType")} value={contentTypeLabel} />
              {item.release && (
                <InfoRow
                  label={t("detail.fields.release")}
                  lock={lockProps("release")}
                  value={<span className={classes.monoValue}>{item.release}</span>}
                />
              )}
              {runtime && (
                <InfoRow
                  label={t("detail.fields.runtime")}
                  lock={lockProps("runtime")}
                  value={<span className={classes.monoValue}>{runtime}</span>}
                />
              )}
              {item.studio && (
                <InfoRow
                  label={t("detail.fields.studio")}
                  lock={lockProps("studio")}
                  value={
                    <FacetBadge
                      kind="studio"
                      id={data.studio_id}
                      name={item.studio}
                      size="xs"
                      variant="transparent"
                    />
                  }
                />
              )}
              {item.publisher && (
                <InfoRow
                  label={t("detail.fields.publisher")}
                  lock={lockProps("publisher")}
                  value={
                    <FacetBadge
                      kind="publisher"
                      id={data.publisher_id}
                      name={item.publisher}
                      size="xs"
                      variant="transparent"
                    />
                  }
                />
              )}
              {item.series && (
                <InfoRow
                  label={t("detail.fields.series")}
                  lock={lockProps("series")}
                  value={
                    <FacetBadge
                      kind="series"
                      id={data.series_id}
                      name={item.series}
                      size="xs"
                      variant="transparent"
                    />
                  }
                />
              )}
              {item.directors && item.directors.length > 0 && (
                <InfoRow
                  label={t("detail.fields.directors")}
                  lock={lockProps("directors")}
                  value={
                    <Group gap={4} justify="flex-end" wrap="wrap">
                      {item.directors.map((director) => (
                        <FacetBadge
                          key={director}
                          kind="director"
                          id={data.director_ids?.[director]}
                          name={director}
                          size="xs"
                          variant="transparent"
                        />
                      ))}
                    </Group>
                  }
                />
              )}
              {item.score != null && (
                <InfoRow
                  label={t("detail.fields.score")}
                  lock={lockProps("score")}
                  value={
                    <span className={classes.infoScore}>
                      <IconStarFilled
                        size={11}
                        fill="var(--am-gold)"
                        color="var(--am-gold)"
                        aria-hidden
                      />
                      {item.score.toFixed(2)}
                    </span>
                  }
                />
              )}
              {item.vr && <InfoRow label={t("detail.fields.vr")} value={<VrBadge />} />}
              {sourceEntries.length > 0 && (
                <InfoRow
                  label={t("detail.fields.sourceUrls")}
                  value={
                    <Group gap={4} justify="flex-end" wrap="wrap">
                      {sourceEntries.map((entry) => (
                        <Badge
                          key={entry.site}
                          component="a"
                          href={entry.url}
                          target="_blank"
                          rel="noreferrer"
                          variant="outline"
                          color="gray"
                          size="xs"
                          rightSection={<IconExternalLinkFilled size={10} />}
                          style={{
                            cursor: "pointer",
                            textTransform: "none",
                            textDecoration: "none",
                          }}
                        >
                          {entry.site}
                        </Badge>
                      ))}
                    </Group>
                  }
                />
              )}
            </div>
          </Panel>

          <Panel title={t("detail.libraries")}>
            {libraryIds.length === 0 ? (
              <EmptyState
                icon={<IconFoldersFilled size={22} stroke={1.25} aria-hidden />}
                text={t("detail.noLibraries")}
                action={
                  <Button
                    size="compact-xs"
                    variant="default"
                    onClick={() => void navigate({ to: "/libraries" })}
                  >
                    {t("detail.browseLibraries")}
                  </Button>
                }
              />
            ) : librariesPending ? (
              <Stack gap={8}>
                <Skeleton height={34} radius="sm" />
                <Skeleton height={34} radius="sm" />
              </Stack>
            ) : (
              <div>
                {libraryIds.map((libraryId) => {
                  const library = librariesById.get(libraryId);
                  const fileCount = data.files.filter(
                    (file) => file.library_id === libraryId,
                  ).length;
                  return (
                    <Link
                      key={libraryId}
                      to="/libraries/$libraryId"
                      params={{ libraryId: String(libraryId) }}
                      className={classes.libraryRow}
                    >
                      <IconFoldersFilled size={15} aria-hidden />
                      <span className={classes.libraryMain}>
                        <span className={classes.libraryName}>
                          {library?.name ?? `#${libraryId}`}
                        </span>
                        {library && <span className={classes.libraryPath}>{library.path}</span>}
                      </span>
                      <span className={classes.libraryCount}>
                        {t("detail.libraryFileCount", { count: fileCount })}
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </Panel>

          {hasExtrafanart && (
            <Panel
              title={t("detail.fields.extrafanart")}
              aside={
                <>
                  <span className={classes.panelMeta}>{item.extrafanart?.length}</span>
                  <LockToggle {...lockProps("extrafanart")} />
                </>
              }
            >
              <FanartStrip images={item.extrafanart ?? []} maxVisible={9} />
            </Panel>
          )}
        </aside>
      </div>

      <Modal
        opened={editOpen}
        onClose={() => setEditOpen(false)}
        title={`${t("edit.title")} — ${item.number}`}
        size="72rem"
        styles={{ body: { paddingBottom: 88 } }}
      >
        {editSchema ? (
          <SchemaForm
            schema={editSchema}
            prefix="editor"
            i18nPrefix="metadata"
            fieldLayout="grid"
            actionsPlacement="affix"
            values={(() => {
              const bag: Record<string, unknown> = { ...item };
              const out: Record<string, unknown> = {};
              for (const key of Object.keys(editSchema.properties ?? {})) {
                out[key] = bag[key] ?? null;
              }
              return out;
            })()}
            onSave={(patch) => updateMutation.mutate({ path: { metadata_id: id }, body: patch })}
            saving={updateMutation.isPending}
          />
        ) : (
          <Text size="sm" c="dimmed">
            {t("common:status.loading")}
          </Text>
        )}
      </Modal>

      <MergeDialog
        metadata={item}
        opened={mergeOpen}
        onClose={() => setMergeOpen(false)}
        onMerged={invalidateDetail}
      />

      {thumbSrc && (
        <PosterCropDialog
          opened={cropOpen}
          onClose={() => setCropOpen(false)}
          metadataId={id}
          thumbUrl={thumbSrc}
          onSuccess={() => {
            invalidateDetail();
            void queryClient.invalidateQueries({ queryKey: listMetadataQueryKey() });
          }}
        />
      )}

      {coverLightboxOpen && coverSrc && (
        <FanartLightbox images={[coverSrc]} onClose={coverLightbox.close} />
      )}
    </div>
  );
}
