import { PageHead } from "@/components/layout/page-head";
import { Alert, Anchor, Badge, Button, Group, Loader, Stack, Text, Title } from "@mantine/core";
import { IconAlertCircleFilled } from "@tabler/icons-react";
import { IconFilterFilled } from "@/components/icons/solid";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, stripSearchParams } from "@tanstack/react-router";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import {
  getFacetOptions,
  listActorsOptions,
  listMetadataInfiniteOptions,
} from "@/client/@tanstack/react-query.gen";
import type { FacetKind } from "@/client/types.gen";
import { FilterChip } from "@/components/common/filter-chip";
import { InfiniteScrollSentinel } from "@/components/common/infinite-scroll-sentinel";
import { SortMenu } from "@/components/common/sort-menu";
import { ActorCardGrid } from "@/components/media/actor-grid";
import { FacetFavoriteStar } from "@/components/media/facet-favorite-star";
import { PosterGrid } from "@/components/media/poster-grid";
import { isOneOf } from "@/lib/exhaustive";
import {
  CATALOG_FACET_KINDS,
  FAVORITE_FACET_KINDS,
  METADATA_SORT_FIELDS,
  SORT_ORDERS,
} from "@/lib/exhaustive-maps";
import { sortOptionsWithoutSeeded } from "@/lib/media/browse";
import { FACET_FILTER_PARAM, metaSearchForFacet } from "@/lib/facets";
import { BROWSE_GC_TIME, GRID_PREFETCH_MARGIN, nextOffsetPageParam } from "@/lib/infinite-list";

const CHUNK = 30;

/** 标签详情页的演员预览条数; 超过后在标题行给出进入演员筛选的入口. */
const ACTOR_PREVIEW = 24;

/** 详情页只保留片库支持的粗筛: 画质 / 字幕 / 文件; 收藏无对应列表参数. */
const facetSearchSchema = z.object({
  definition: z.string().optional(),
  has_subtitle: z.enum(["true"]).optional(),
  has_files: z.enum(["true"]).optional(),
  sort_by: z.enum(METADATA_SORT_FIELDS).catch("updated_at").default("updated_at"),
  order: z.enum(SORT_ORDERS).catch("desc").default("desc"),
});

export const Route = createFileRoute("/catalog/$kind_/$facetId")({
  validateSearch: facetSearchSchema,
  search: {
    middlewares: [stripSearchParams({ sort_by: "updated_at", order: "desc" })],
  },
  component: FacetDetailPage,
});

function FacetDetailPage() {
  const { kind: rawKind, facetId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { t } = useTranslation(["metadata", "common"]);

  const id = Number(facetId);
  const validId = Number.isInteger(id) && id > 0;
  const validKind = isOneOf(CATALOG_FACET_KINDS, rawKind);
  const kind: FacetKind = validKind ? rawKind : "tag";
  const param = FACET_FILTER_PARAM[kind];

  const { data: facet, isLoading: facetLoading } = useQuery({
    ...getFacetOptions({ path: { kind, facet_id: id } }),
    enabled: validKind && validId,
  });
  const { data, isLoading, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery({
    ...listMetadataInfiniteOptions({
      query: {
        limit: CHUNK,
        [param]: id,
        definition: search.definition,
        has_subtitle: search.has_subtitle === "true" ? true : undefined,
        has_files: search.has_files === "true" ? true : undefined,
        sort_by: search.sort_by,
        order: search.order,
      },
    }),
    enabled: validKind && validId,
    initialPageParam: 0,
    getNextPageParam: nextOffsetPageParam,
    gcTime: BROWSE_GC_TIME,
  });

  const items = useMemo(() => data?.pages.flatMap((p) => p.items) ?? [], [data]);
  const total = data?.pages[0]?.total ?? 0;

  // 用户标签可挂在影片与演员两侧, 标签详情页同时列出两类; 某一类为空时整段不渲染.
  // 两个条数在各自查询 resolve 前都是 0, 因此加载期不能据此判定为空: 影片分区照常渲染
  // (PosterGrid 自带骨架), 空状态须等两侧都加载完, 否则冷加载会先闪一行「空」再被内容替换.
  const isUserTag = kind === "user_tag";
  const { data: actorData, isLoading: actorLoading } = useQuery({
    ...listActorsOptions({ query: { limit: ACTOR_PREVIEW, user_tag_ids: [id] } }),
    enabled: isUserTag && validId,
  });
  const actorItems = actorData?.items ?? [];
  const actorTotal = actorData?.total ?? 0;
  const showFilms = !isUserTag || isLoading || total > 0;
  const showActors = isUserTag && actorTotal > 0;
  const showEmpty = isUserTag && !isLoading && !actorLoading && total === 0 && actorTotal === 0;

  if (!validKind || !validId) {
    return (
      <Alert color="red" icon={<IconAlertCircleFilled size={18} />}>
        {t("common:status.error")}
      </Alert>
    );
  }

  return (
    <Stack gap="md">
      <PageHead
        group="taxonomy"
        eyebrowLabel={`${t(`browse.kinds.${kind}`)} / ${facet?.name ?? id}`}
        breadcrumb={
          <>
            <Link to="/catalog">{t("browse.parent")}</Link>
            <span aria-hidden>/</span>
            <Link to="/catalog/$kind" params={{ kind }}>
              {t(`browse.kinds.${kind}`)}
            </Link>
            <span aria-hidden>/</span>
            <span data-current>{facet?.name ?? id}</span>
          </>
        }
        title={facetLoading ? <Loader size="sm" /> : facet?.name}
        count={
          facet != null && !isUserTag
            ? t("common:pagination.totalItems", { count: facet.count })
            : undefined
        }
        actions={
          <Group gap="xs">
            {/* 窄屏列表视图没有动作列, 收藏一律在这里操作. */}
            {facet && isOneOf(FAVORITE_FACET_KINDS, kind) && (
              <FacetFavoriteStar kind={kind} facetId={facet.id} isFavorite={facet.is_favorite} />
            )}
            <Link
              to="/meta"
              search={metaSearchForFacet(kind, id)}
              style={{ textDecoration: "none" }}
            >
              <Button
                variant="light"
                size="sm"
                leftSection={<IconFilterFilled size={14} />}
                component="span"
              >
                {t("browse.filterInMeta")}
              </Button>
            </Link>
          </Group>
        }
      />

      {showFilms && (
        <Group gap="xs" wrap="wrap" align="center">
          <FilterChip
            label={t("search.all")}
            active={
              !search.definition && search.has_subtitle !== "true" && search.has_files !== "true"
            }
            onClick={() =>
              void navigate({
                search: (prev) => ({
                  ...prev,
                  definition: undefined,
                  has_subtitle: undefined,
                  has_files: undefined,
                }),
              })
            }
          />
          <FilterChip
            label="4K"
            active={search.definition === "4K"}
            onClick={() =>
              void navigate({
                search: (prev) => ({
                  ...prev,
                  definition: prev.definition === "4K" ? undefined : "4K",
                }),
              })
            }
          />
          <FilterChip
            label={t("search.hasSubtitle")}
            active={search.has_subtitle === "true"}
            onClick={() =>
              void navigate({
                search: (prev) => ({
                  ...prev,
                  has_subtitle: prev.has_subtitle === "true" ? undefined : "true",
                }),
              })
            }
          />
          <FilterChip
            label={t("search.hasFilesYes")}
            active={search.has_files === "true"}
            onClick={() =>
              void navigate({
                search: (prev) => ({
                  ...prev,
                  has_files: prev.has_files === "true" ? undefined : "true",
                }),
              })
            }
          />
          <span style={{ flex: 1 }} />
          <SortMenu
            options={sortOptionsWithoutSeeded().map((option) => ({
              value: option.value,
              label: t(option.labelKey),
            }))}
            sortBy={search.sort_by}
            order={search.order}
            defaultSortBy="updated_at"
            defaultOrder="desc"
            onChange={(sort_by, order) =>
              void navigate({ search: (prev) => ({ ...prev, sort_by, order }) })
            }
          />
        </Group>
      )}

      {showFilms && (
        <Stack gap="xs">
          {isUserTag && (
            <Group gap="xs" align="center">
              <Title order={3}>{t("browse.tagFilms")}</Title>
              {!isLoading && <Badge variant="light">{total}</Badge>}
            </Group>
          )}
          <PosterGrid
            items={items}
            loading={isLoading && items.length === 0}
            emptyMessage={t("empty")}
          />
          {items.length > 0 && (
            <InfiniteScrollSentinel
              hasNextPage={Boolean(hasNextPage)}
              isFetchingNextPage={isFetchingNextPage}
              fetchNextPage={() => void fetchNextPage()}
              prefetchMargin={GRID_PREFETCH_MARGIN}
              loadedCount={items.length}
              totalCount={total}
              loadedLabel={t("common:pagination.loadedOfTotal", { loaded: items.length, total })}
            />
          )}
        </Stack>
      )}

      {showActors && (
        <Stack gap="xs">
          <Group gap="xs" align="center">
            <Title order={3}>{t("browse.tagActors")}</Title>
            <Badge variant="light">{actorTotal}</Badge>
            {actorTotal > actorItems.length && (
              <Link
                to="/actors"
                search={{ user_tag_id: [id], gender: [] }}
                style={{ textDecoration: "none" }}
              >
                <Anchor component="span" size="sm">
                  {t("actors.viewAll", { count: actorTotal })}
                </Anchor>
              </Link>
            )}
          </Group>
          <ActorCardGrid items={actorItems} />
        </Stack>
      )}

      {showEmpty && (
        <Text c="dimmed" size="sm">
          {t("common:status.empty")}
        </Text>
      )}
    </Stack>
  );
}
