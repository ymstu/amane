import { ActionIcon, Button, Group, Menu, Skeleton, Tooltip } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { IconTrashFilled, IconUserFilled } from "@tabler/icons-react";
import {
  IconCrop,
  IconEraser,
  IconLockOpen,
  IconRefresh,
  IconCheckFilled,
  IconDotsFilled,
  IconExternalLinkFilled,
  IconFilterFilled,
  IconLockFilled,
  IconPencilFilled,
  IconStarFilled,
} from "@/components/icons/solid";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Fragment, type ReactNode, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  batchActorsMutation,
  batchFacetsMutation,
  batchSubmitTasksMutation,
  getActorOptions,
  getActorQueryKey,
  listActorsQueryKey,
  listMetadataInfiniteOptions,
  listMetadataQueryKey,
  renameFacetMutation,
  setActorLocksMutation,
  updateActorMutation,
} from "@/client/@tanstack/react-query.gen";
import type { ActorField, ActorResponse, CacheKind } from "@/client/types.gen";
import { InfiniteScrollSentinel } from "@/components/common/infinite-scroll-sentinel";
import { SortMenu } from "@/components/common/sort-menu";
import { ActorAvatarCropDialog } from "@/components/media/actor-avatar-crop-dialog";
import { ActorEditDialog } from "@/components/media/actor-edit-dialog";
import { ActorUserTags } from "@/components/media/actor-user-tags";
import { ClearPersonNotice } from "@/components/media/clear-person-notice";
import { FanartLightbox } from "@/components/media/fanart-lightbox";
import { LockChip, LockToggle, type LockProps } from "@/components/media/field-lock";
import { PosterGrid } from "@/components/media/poster-grid";
import { ProxyImage } from "@/components/media/proxy-image";
import { ACTOR_FIELD_LABEL_KEY, LOCKABLE_ACTOR_FIELDS } from "@/lib/actors/fields";
import { extractErrorMessage } from "@/lib/api-error";
import { confirm } from "@/lib/confirm";
import { metaSearchForFacet } from "@/lib/facets";
import { ageFromBirthday } from "@/lib/format-birthday";
import { formatRelativeTime } from "@/lib/format-relative-time";
import { BROWSE_GC_TIME, GRID_PREFETCH_MARGIN, nextOffsetPageParam } from "@/lib/infinite-list";
import { DEFAULT_METADATA_SORT_PREFERENCE, sortOptionsWithoutSeeded } from "@/lib/media/browse";
import { proxyImageUrl } from "@/lib/utils";
import { useUIStore } from "@/stores/ui";
import classes from "./actor-detail.module.css";

const CHUNK = 30;

/** 出演作品的排序项: 排除需要种子的项, 该页不生成种子. */
const ACTOR_WORKS_SORT_OPTIONS = sortOptionsWithoutSeeded();

/** 作品区比浏览页少一列: 设计稿的详情页在 774px 栏内排 5 列. */
const ACTOR_WORKS_GRID_COLS = { base: 2, xs: 3, sm: 3, md: 4, lg: 5, xl: 5 } as const;

/** 三围共用一个信息行, 每项各有锁. */
const MEASUREMENT_FIELDS = ["bust", "waist", "hip"] satisfies readonly ActorField[];

interface Kpi {
  key: string;
  value: string;
  label: string;
}

export const Route = createFileRoute("/actors/$actorId")({
  component: ActorDetailPage,
});

/** 资料区的「键左值右」信息行; 锁控件紧跟标签. */
function InfoRow({
  label,
  locks,
  children,
  mono = false,
  note,
}: {
  label: string;
  locks?: ReactNode;
  children: ReactNode;
  mono?: boolean;
  note?: ReactNode;
}) {
  return (
    <div className={classes.row}>
      <div className={classes.rowMain}>
        <div className={classes.rowKey}>
          <span>{label}</span>
          {locks}
        </div>
        <div className={mono ? `${classes.rowValue} ${classes.mono}` : classes.rowValue}>
          {children}
        </div>
      </div>
      {note != null && <div className={classes.rowNote}>{note}</div>}
    </div>
  );
}

function ActorDetailPage() {
  const { actorId } = Route.useParams();
  const { t } = useTranslation(["metadata", "common"]);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const id = Number(actorId);
  const validId = Number.isInteger(id) && id > 0;

  const [editOpen, setEditOpen] = useState(false);
  const [cropOpen, setCropOpen] = useState(false);
  const actorWorksSort = useUIStore((state) => state.actorWorksSort);
  const setActorWorksSort = useUIStore((state) => state.setActorWorksSort);
  // 该页只服务过滤后的排序项: 存储里残留的其它值 (例如早先选中过的随机) 回落默认, 不发注定失败的请求.
  const worksSort = ACTOR_WORKS_SORT_OPTIONS.some(
    (option) => option.value === actorWorksSort.sort_by,
  )
    ? actorWorksSort
    : DEFAULT_METADATA_SORT_PREFERENCE;

  const { data: actor, isLoading: actorLoading } = useQuery({
    ...getActorOptions({ path: { actor_id: id } }),
    enabled: validId,
  });

  const { data, isLoading, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery({
    ...listMetadataInfiniteOptions({
      query: {
        limit: CHUNK,
        actor_id: [id],
        sort_by: worksSort.sort_by,
        order: worksSort.order,
      },
    }),
    enabled: validId,
    initialPageParam: 0,
    getNextPageParam: nextOffsetPageParam,
    gcTime: BROWSE_GC_TIME,
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({
      queryKey: getActorQueryKey({ path: { actor_id: id } }),
    });
    void queryClient.invalidateQueries({ queryKey: listActorsQueryKey() });
  };

  const scrapeMutation = useMutation({
    ...batchSubmitTasksMutation(),
    onSuccess: (res) => {
      if (res.submitted > 0) {
        notifications.show({ message: t("browse.scrapeQueued"), color: "blue" });
        invalidate();
        return;
      }
      notifications.show({ message: t("common:toast.operationFailed"), color: "red" });
    },
    onError: (err) =>
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      }),
  });

  const updateMutation = useMutation({
    ...updateActorMutation(),
    onSuccess: () => {
      notifications.show({ message: t("common:toast.metadataUpdated"), color: "blue" });
      setEditOpen(false);
      invalidate();
    },
    onError: (err) =>
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      }),
  });

  const renameMutation = useMutation({
    ...renameFacetMutation(),
    onSuccess: () => {
      notifications.show({ message: t("actors.setDisplayNameDone"), color: "blue" });
      invalidate();
      // 展示名改写会同步影片真值, 刷新片库列表中的演员名
      void queryClient.invalidateQueries({ queryKey: listMetadataQueryKey() });
    },
    onError: (err) =>
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      }),
  });

  const favoriteMutation = useMutation({
    ...batchActorsMutation(),
    onSuccess: () => invalidate(),
    onError: (err) =>
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      }),
  });

  const clearMutation = useMutation({
    ...batchActorsMutation(),
    onSuccess: (res) => {
      if ((res.cleared ?? 0) > 0) {
        notifications.show({ message: t("actors.clearPersonDone"), color: "blue" });
        invalidate();
        return;
      }
      notifications.show({ message: t("common:toast.operationFailed"), color: "red" });
    },
    onError: (err) =>
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      }),
  });

  const deleteMutation = useMutation({
    ...batchFacetsMutation(),
    onSuccess: (res) => {
      // changed 为 0 说明演员已不在 (并发删除或陈旧页面), 此时留在原地报失败而不是「成功并跳走」.
      if (res.changed === 0) {
        notifications.show({ message: t("common:toast.operationFailed"), color: "red" });
        return;
      }
      notifications.show({ message: t("common:toast.facetDeleted"), color: "blue" });
      void navigate({ to: "/actors" });
    },
    onError: (err) =>
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      }),
  });

  const [pendingLock, setPendingLock] = useState<ActorField | null>(null);
  const [lockTarget, setLockTarget] = useState<{ id: number; fields: ActorField[] } | null>(null);
  // 锁写入串行化: 在途点击合并为最后目标, 结算后补发.
  const queuedLocksRef = useRef<{ id: number; fields: ActorField[] } | null>(null);
  const lockMutation = useMutation({
    ...setActorLocksMutation(),
    onSuccess: async (_data, variables) => {
      // 失效按本次请求的条目; 等重取完成再撤销乐观显示, 避免图标回退翻转.
      await queryClient.invalidateQueries({
        queryKey: getActorQueryKey({ path: { actor_id: variables.path.actor_id } }),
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
        lockMutation.mutate({ path: { actor_id: queued.id }, body: { fields: queued.fields } });
        return;
      }
      setPendingLock(null);
      setLockTarget(null);
    },
  });
  const serverLockedFields = useMemo(
    () => new Set<ActorField>(actor?.locked_fields ?? []),
    [actor?.locked_fields],
  );
  // 乐观显示目标集合; 在途状态不扩散到其它锁控件.
  const lockedFields = useMemo(
    () =>
      lockTarget && lockTarget.id === id
        ? new Set<ActorField>(lockTarget.fields)
        : serverLockedFields,
    [lockTarget, id, serverLockedFields],
  );
  const allLocked = LOCKABLE_ACTOR_FIELDS.every((field) => lockedFields.has(field));

  function applyLocks(fields: readonly ActorField[], pending: ActorField | null = null) {
    const target = [...fields];
    setPendingLock(pending);
    setLockTarget({ id, fields: target });
    if (lockMutation.isPending) {
      queuedLocksRef.current = { id, fields: target };
      return;
    }
    lockMutation.mutate({ path: { actor_id: id }, body: { fields: target } });
  }

  function toggleLock(field: ActorField) {
    const next = new Set(lockedFields);
    if (next.has(field)) {
      next.delete(field);
    } else {
      next.add(field);
    }
    applyLocks(
      LOCKABLE_ACTOR_FIELDS.filter((candidate) => next.has(candidate)),
      field,
    );
  }

  const lockProps = (field: ActorField): LockProps<ActorField> => ({
    field,
    locked: lockedFields.has(field),
    busy: pendingLock === field,
    onToggleLock: toggleLock,
  });

  async function handleClear() {
    const ok = await confirm({
      title: t("actors.clearPerson"),
      message: (
        <ClearPersonNotice first={t("actors.clearPersonFields", { name: actor?.name ?? "" })} />
      ),
      confirmLabel: t("actors.clearPerson"),
    });
    if (!ok) return;
    clearMutation.mutate({ body: { ids: [id], action: "clear_person" } });
  }

  async function handleSetDisplay(alias: string) {
    const ok = await confirm({
      title: t("actors.setDisplayName"),
      message: t("actors.setDisplayNameBody", { name: actor?.name ?? "", alias }),
      confirmLabel: t("actors.setDisplayName"),
    });
    if (!ok) return;
    renameMutation.mutate({ path: { kind: "actor", facet_id: id }, body: { name: alias } });
  }

  async function handleDelete() {
    const ok = await confirm({
      title: t("common:actions.delete"),
      message: t("manage.deleteFacetBody", { name: actor?.name ?? "" }),
      confirmLabel: t("common:actions.delete"),
    });
    if (!ok) return;
    deleteMutation.mutate({ path: { kind: "actor" }, body: { facet_ids: [id], action: "delete" } });
  }

  const items = useMemo(() => data?.pages.flatMap((p) => p.items) ?? [], [data]);
  const total = data?.pages[0]?.total ?? 0;

  if (!validId) {
    return (
      <div className={classes.missing}>
        <span>{t("common:status.error")}</span>
        <Link to="/actors" className={classes.missingLink}>
          {t("actors.title")}
        </Link>
      </div>
    );
  }

  return (
    <div className={classes.page}>
      <div className={classes.crumb}>
        <Link to="/actors" className={classes.crumbLink}>
          {t("actors.title")}
        </Link>
        {actor != null && (
          <>
            <span className={classes.crumbSep} aria-hidden>
              /
            </span>
            <span className={classes.crumbCurrent}>{actor.name}</span>
          </>
        )}
      </div>

      {actorLoading && actor == null ? (
        <div className={classes.hero}>
          <div className={classes.avatarCol}>
            <div className={classes.avatarSkeleton}>
              <Skeleton w="100%" h="100%" radius={12} animate={false} />
            </div>
          </div>
          <div className={classes.heroBody}>
            <Skeleton h={34} w="45%" radius={8} animate={false} />
            <Skeleton h={14} w="60%" radius={4} animate={false} />
            <Skeleton h={14} w="35%" radius={4} animate={false} />
            <Group gap="xl" mt={8}>
              <Skeleton h={38} w={56} radius={8} animate={false} />
              <Skeleton h={38} w={56} radius={8} animate={false} />
              <Skeleton h={38} w={56} radius={8} animate={false} />
            </Group>
          </div>
        </div>
      ) : actor != null ? (
        <ActorHero
          actor={actor}
          scrapePending={scrapeMutation.isPending}
          clearPending={clearMutation.isPending}
          lockProps={lockProps}
          lockedFields={lockedFields}
          allLocked={allLocked}
          onToggleLock={toggleLock}
          onApplyLocks={applyLocks}
          onScrape={(useCache) =>
            scrapeMutation.mutate({
              body: { submissions: [{ type: "actor_scrape", actor_id: id, use_cache: useCache }] },
            })
          }
          onEdit={() => setEditOpen(true)}
          onCrop={() => setCropOpen(true)}
          onClear={() => void handleClear()}
          onDelete={() => void handleDelete()}
          onSetDisplay={(alias) => void handleSetDisplay(alias)}
          favoritePending={favoriteMutation.isPending}
          onToggleFavorite={() =>
            favoriteMutation.mutate({
              body: { ids: [id], action: actor.is_favorite ? "unfavorite" : "favorite" },
            })
          }
        />
      ) : (
        <div className={classes.missing}>
          <span>{t("common:status.error")}</span>
          <Link to="/actors" className={classes.missingLink}>
            {t("actors.title")}
          </Link>
        </div>
      )}

      <div className={classes.columns}>
        <section className={classes.works}>
          <div className={classes.worksHead}>
            <h2 className={classes.worksTitle}>
              {t("actors.works")}
              {isLoading && data == null ? (
                <Skeleton h={11} w={44} radius={4} animate={false} />
              ) : (
                <span className={classes.worksCount}>
                  {t("actors.worksCountShort", { count: total })}
                </span>
              )}
            </h2>
            <SortMenu
              options={ACTOR_WORKS_SORT_OPTIONS.map((option) => ({
                value: option.value,
                label: t(option.labelKey),
              }))}
              sortBy={worksSort.sort_by}
              order={worksSort.order}
              defaultSortBy={DEFAULT_METADATA_SORT_PREFERENCE.sort_by}
              defaultOrder={DEFAULT_METADATA_SORT_PREFERENCE.order}
              onChange={(sortBy, order) => setActorWorksSort({ sort_by: sortBy, order })}
            />
          </div>

          <div className={classes.worksBody}>
            <PosterGrid
              items={items}
              loading={isLoading && items.length === 0}
              emptyMessage={t("empty")}
              actorBirthday={actor?.birthday}
              cols={ACTOR_WORKS_GRID_COLS}
            />

            {items.length > 0 && (
              <InfiniteScrollSentinel
                hasNextPage={Boolean(hasNextPage)}
                isFetchingNextPage={isFetchingNextPage}
                fetchNextPage={() => void fetchNextPage()}
                prefetchMargin={GRID_PREFETCH_MARGIN}
                loadedCount={items.length}
                totalCount={total}
                loadedLabel={t("common:pagination.loadedOfTotal", {
                  loaded: items.length,
                  total,
                })}
              />
            )}
          </div>
        </section>

        {actor != null && (
          <aside className={classes.side}>
            <ActorProfile
              actor={actor}
              lockedFields={lockedFields}
              lockProps={lockProps}
              onEdit={() => setEditOpen(true)}
            />
          </aside>
        )}
      </div>

      {actor != null && (
        <ActorEditDialog
          actor={actor}
          opened={editOpen}
          onClose={() => setEditOpen(false)}
          saving={updateMutation.isPending}
          onSave={(body) => updateMutation.mutate({ path: { actor_id: id }, body })}
        />
      )}

      {actor != null && (actor.image_urls?.[0] ?? "") !== "" && (
        <ActorAvatarCropDialog
          opened={cropOpen}
          onClose={() => setCropOpen(false)}
          actorId={actor.id}
          imageUrl={actor.image_urls?.[0] ?? ""}
          onSuccess={invalidate}
        />
      )}
    </div>
  );
}

function ActorHero({
  actor,
  scrapePending,
  clearPending,
  lockProps,
  lockedFields,
  allLocked,
  onToggleLock,
  onApplyLocks,
  onScrape,
  onEdit,
  onCrop,
  onClear,
  onDelete,
  onSetDisplay,
  onToggleFavorite,
  favoritePending,
}: {
  actor: ActorResponse;
  scrapePending: boolean;
  clearPending: boolean;
  onToggleFavorite: () => void;
  favoritePending: boolean;
  lockProps: (field: ActorField) => LockProps<ActorField>;
  lockedFields: ReadonlySet<ActorField>;
  allLocked: boolean;
  onToggleLock: (field: ActorField) => void;
  onApplyLocks: (fields: readonly ActorField[]) => void;
  onScrape: (useCache: CacheKind[]) => void;
  onEdit: () => void;
  onCrop: () => void;
  onClear: () => void;
  onDelete: () => void;
  onSetDisplay: (alias: string) => void;
}) {
  const { t } = useTranslation(["metadata", "common"]);
  const [lightboxOpen, lightbox] = useDisclosure(false);
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const imageUrls = actor.image_urls ?? [];
  const primaryImage = imageUrls[0];
  const showImage = primaryImage != null && primaryImage !== "" && primaryImage !== failedImage;
  const aliases = actor.aliases ?? [];
  const sourceUrls = Object.entries(actor.source_urls ?? {}).filter(([, url]) =>
    /^https?:\/\//i.test(url),
  );
  const hasMeasurements = actor.bust != null || actor.waist != null || actor.hip != null;
  const measurements = hasMeasurements
    ? `${actor.bust ?? "-"} / ${actor.waist ?? "-"} / ${actor.hip ?? "-"}`
    : null;
  const age = ageFromBirthday(actor.birthday);
  const favorite = actor.is_favorite === true;

  const kpis: Kpi[] = [
    actor.count != null
      ? { key: "works", value: String(actor.count), label: t("actors.works") }
      : null,
    age != null ? { key: "age", value: String(age), label: t("actors.age") } : null,
    actor.height != null
      ? { key: "height", value: String(actor.height), label: t("browse.person.height") }
      : null,
    measurements != null
      ? { key: "measurements", value: measurements, label: t("browse.person.measurements") }
      : null,
  ].filter((kpi): kpi is Kpi => kpi != null);

  return (
    <div className={classes.hero}>
      <div className={classes.avatarCol}>
        {showImage ? (
          <button type="button" className={classes.avatarButton} onClick={lightbox.open}>
            <ProxyImage
              src={proxyImageUrl(primaryImage) ?? primaryImage}
              alt={actor.name}
              referrerPolicy="no-referrer"
              loading="lazy"
              className={classes.avatarImage}
              onError={() => setFailedImage(primaryImage)}
            />
          </button>
        ) : (
          <div className={classes.avatarFallback}>
            <IconUserFilled size={26} stroke={1.5} />
            <span>{t("actors.noPhoto")}</span>
          </div>
        )}
        {showImage && (
          <Button
            size="compact-sm"
            variant="subtle"
            className={classes.avatarAction}
            leftSection={<IconCrop size={13} />}
            onClick={onCrop}
          >
            {t("actors.cropAvatar.action")}
          </Button>
        )}
        <div className={classes.avatarLock}>
          <LockChip label={t("actors.imagesEdit")} {...lockProps("image_urls")} />
        </div>
      </div>

      <div className={classes.heroBody}>
        <h1 className={classes.name}>{actor.name}</h1>

        {(aliases.length > 0 || lockedFields.has("aliases")) && (
          <div className={classes.aliasRow}>
            <span className={classes.metaLabel}>{t("browse.person.aliases")}</span>
            <LockToggle {...lockProps("aliases")} />
            <div className={classes.aliasList}>
              {aliases.length > 0 ? (
                aliases.map((alias, index) => (
                  <Fragment key={alias}>
                    {index > 0 && <span className={classes.dot} aria-hidden />}
                    <Tooltip label={t("actors.setDisplayName")} withArrow>
                      <button
                        type="button"
                        className={classes.alias}
                        onClick={() => onSetDisplay(alias)}
                      >
                        {alias}
                      </button>
                    </Tooltip>
                  </Fragment>
                ))
              ) : (
                <span className={classes.empty}>—</span>
              )}
            </div>
          </div>
        )}

        {sourceUrls.length > 0 && (
          <div className={classes.sources}>
            <span className={classes.metaLabel}>{t("actors.sources")}</span>
            <span className={classes.sourceList}>
              {sourceUrls.map(([site, url], index) => (
                <Fragment key={site}>
                  {index > 0 && <span className={classes.dot} aria-hidden />}
                  <a className={classes.sourceLink} href={url} target="_blank" rel="noreferrer">
                    {site}
                    <IconExternalLinkFilled size={10} />
                  </a>
                </Fragment>
              ))}
            </span>
          </div>
        )}

        {kpis.length > 0 && (
          <div className={classes.kpis}>
            {kpis.map((kpi) => (
              <div key={kpi.key} className={classes.kpi}>
                <span className={classes.kpiValue}>{kpi.value}</span>
                <span className={classes.kpiLabel}>{kpi.label}</span>
              </div>
            ))}
          </div>
        )}

        <div className={classes.tags}>
          <ActorUserTags actorId={actor.id} attached={actor.user_tags ?? []} />
        </div>

        <div className={classes.actions}>
          <Button
            variant="default"
            size="sm"
            className={favorite ? classes.favoriteActive : undefined}
            leftSection={<IconStarFilled size={15} fill={favorite ? "currentColor" : "none"} />}
            loading={favoritePending}
            aria-pressed={favorite}
            onClick={onToggleFavorite}
          >
            {favorite ? t("favorite.remove") : t("favorite.add")}
          </Button>

          <Menu shadow="md" position="bottom-start">
            <Menu.Target>
              <Button
                size="sm"
                variant="default"
                leftSection={<IconRefresh size={14} />}
                loading={scrapePending}
              >
                {t("browse.scrapeActor")}
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item onClick={() => onScrape(["metadata", "trans"])}>
                <div className={classes.menuTitle}>{t("common:actions.scrapeNormal")}</div>
                <div className={classes.menuHint}>{t("common:actions.scrapeNormalDesc")}</div>
              </Menu.Item>
              <Menu.Item onClick={() => onScrape([])}>
                <div className={classes.menuTitle}>{t("common:actions.scrapeForce")}</div>
                <div className={classes.menuHint}>{t("common:actions.scrapeForceDesc")}</div>
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>

          <Button
            size="sm"
            variant="default"
            leftSection={<IconPencilFilled size={14} />}
            onClick={onEdit}
          >
            {t("common:actions.edit")}
          </Button>

          <Link
            to="/meta"
            search={metaSearchForFacet("actor", actor.id)}
            className={classes.actionLink}
          >
            <Button
              size="sm"
              variant="default"
              leftSection={<IconFilterFilled size={14} />}
              component="span"
            >
              {t("actors.goToLibrary")}
            </Button>
          </Link>

          <Menu shadow="md" position="bottom-end" width={220}>
            <Menu.Target>
              <ActionIcon
                size={36}
                variant="default"
                aria-label={t("actors.more")}
                title={t("actors.more")}
              >
                <IconDotsFilled size={17} />
              </ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Sub>
                <Menu.Sub.Target>
                  <Menu.Sub.Item leftSection={<IconLockFilled size={14} />}>
                    {t("actors.lockManage")}
                  </Menu.Sub.Item>
                </Menu.Sub.Target>
                <Menu.Sub.Dropdown>
                  <Menu.Item onClick={() => onApplyLocks(allLocked ? [] : LOCKABLE_ACTOR_FIELDS)}>
                    {allLocked ? t("lock.clearAll") : t("lock.all")}
                  </Menu.Item>
                  <Menu.Divider />
                  {LOCKABLE_ACTOR_FIELDS.map((field) => (
                    <Menu.Item
                      key={field}
                      onClick={() => onToggleLock(field)}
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
                      {t(ACTOR_FIELD_LABEL_KEY[field])}
                    </Menu.Item>
                  ))}
                </Menu.Sub.Dropdown>
              </Menu.Sub>
              <Menu.Divider />
              <Menu.Item
                leftSection={<IconEraser size={14} />}
                disabled={clearPending}
                onClick={onClear}
              >
                {t("actors.clearPerson")}
              </Menu.Item>
              <Menu.Item color="red" leftSection={<IconTrashFilled size={14} />} onClick={onDelete}>
                {t("common:actions.delete")}
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </div>
      </div>

      {lightboxOpen && imageUrls.length > 0 && (
        <FanartLightbox images={imageUrls} initialIndex={0} onClose={lightbox.close} />
      )}
    </div>
  );
}

/** 右栏资料: 键左值右的信息行, 每行保留字段锁; 无资料时给中性说明. */
function ActorProfile({
  actor,
  lockedFields,
  lockProps,
  onEdit,
}: {
  actor: ActorResponse;
  lockedFields: ReadonlySet<ActorField>;
  lockProps: (field: ActorField) => LockProps<ActorField>;
  onEdit: () => void;
}) {
  const { t, i18n } = useTranslation(["metadata", "common"]);
  const age = ageFromBirthday(actor.birthday);
  const birthdayLabel = actor.birthday
    ? age != null
      ? t("actors.birthdayWithAge", { date: actor.birthday, age })
      : actor.birthday
    : null;
  const hasMeasurements = actor.bust != null || actor.waist != null || actor.hip != null;
  const measurements = hasMeasurements
    ? `${actor.bust ?? "-"} / ${actor.waist ?? "-"} / ${actor.hip ?? "-"}`
    : null;
  const measurementLocked = MEASUREMENT_FIELDS.some((field) => lockedFields.has(field));
  const updatedLabel = actor.updated_at
    ? t("actors.updatedRelative", {
        time: formatRelativeTime(actor.updated_at, i18n.language, t("actors.justNow")),
      })
    : null;
  const hasProfileData =
    birthdayLabel != null ||
    Boolean(actor.birthplace) ||
    actor.height != null ||
    measurements != null ||
    Boolean(actor.cup) ||
    Boolean(actor.tagline) ||
    Boolean(actor.overview);

  return (
    <>
      <section className={classes.panel}>
        <div className={classes.panelHead}>
          <h2 className={classes.panelTitle}>{t("actors.profile")}</h2>
          {updatedLabel != null && <span className={classes.panelMeta}>{updatedLabel}</span>}
        </div>
        <div className={classes.rows}>
          <InfoRow
            label={t("browse.person.gender")}
            locks={<LockToggle {...lockProps("gender")} />}
            note={
              (actor.gender ?? "unknown") === "unknown" ? t("actors.genderUnknownHint") : undefined
            }
          >
            {t(`browse.person.gender_${actor.gender ?? "unknown"}`)}
          </InfoRow>

          {(birthdayLabel != null || lockedFields.has("birthday")) && (
            <InfoRow
              label={t("browse.person.birthday")}
              locks={<LockToggle {...lockProps("birthday")} />}
              mono
            >
              {birthdayLabel ?? <span className={classes.empty}>—</span>}
            </InfoRow>
          )}

          {(Boolean(actor.birthplace) || lockedFields.has("birthplace")) && (
            <InfoRow
              label={t("browse.person.birthplace")}
              locks={<LockToggle {...lockProps("birthplace")} />}
            >
              {actor.birthplace ? actor.birthplace : <span className={classes.empty}>—</span>}
            </InfoRow>
          )}

          {(actor.height != null || lockedFields.has("height")) && (
            <InfoRow
              label={t("browse.person.height")}
              locks={<LockToggle {...lockProps("height")} />}
              mono
            >
              {actor.height != null ? (
                t("browse.person.cm", { value: actor.height })
              ) : (
                <span className={classes.empty}>—</span>
              )}
            </InfoRow>
          )}

          {(measurements != null || measurementLocked) && (
            <InfoRow
              label={t("browse.person.measurements")}
              locks={MEASUREMENT_FIELDS.map((field) => (
                <LockToggle key={field} {...lockProps(field)} />
              ))}
              mono
            >
              {measurements ?? <span className={classes.empty}>—</span>}
            </InfoRow>
          )}

          {(Boolean(actor.cup) || lockedFields.has("cup")) && (
            <InfoRow
              label={t("browse.person.cup")}
              locks={<LockToggle {...lockProps("cup")} />}
              mono
            >
              {actor.cup ? actor.cup : <span className={classes.empty}>—</span>}
            </InfoRow>
          )}

          {(Boolean(actor.tagline) || lockedFields.has("tagline")) && (
            <InfoRow
              label={t("browse.person.tagline")}
              locks={<LockToggle {...lockProps("tagline")} />}
            >
              {actor.tagline ? actor.tagline : <span className={classes.empty}>—</span>}
            </InfoRow>
          )}

          {!hasProfileData && (
            <div className={classes.panelEmpty}>
              <span className={classes.panelEmptyText}>{t("actors.noProfile")}</span>
              <Button
                size="compact-sm"
                variant="subtle"
                leftSection={<IconPencilFilled size={13} />}
                onClick={onEdit}
              >
                {t("common:actions.edit")}
              </Button>
            </div>
          )}
        </div>
      </section>

      {(Boolean(actor.overview) || lockedFields.has("overview")) && (
        <section className={classes.panel}>
          <div className={classes.panelHead}>
            <h2 className={classes.panelTitle}>{t("browse.person.overview")}</h2>
            <div className={classes.panelHeadActions}>
              <LockToggle {...lockProps("overview")} />
            </div>
          </div>
          <div className={classes.overview}>
            {actor.overview ? (
              <p className={classes.overviewText}>{actor.overview}</p>
            ) : (
              <span className={classes.empty}>—</span>
            )}
          </div>
        </section>
      )}
    </>
  );
}
