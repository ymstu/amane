import { Stack, Text } from "@mantine/core";
import { IconArrowRight } from "@/components/icons/solid";
import { useQuery, useQueries } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { listFacetsOptions } from "@/client/@tanstack/react-query.gen";
import type { FacetResponse } from "@/client/types.gen";
import { PageHead } from "@/components/layout/page-head";
import { FacetFavoriteMark } from "@/components/media/facet-favorite-star";
import { CATALOG_FACET_KINDS, FAVORITE_FACET_KINDS } from "@/lib/exhaustive-maps";
import { FACET_KIND_ICON } from "@/lib/facets";
import classes from "@/routes/catalog.module.css";

export const Route = createFileRoute("/catalog/")({ component: CatalogIndexPage });

/** 每个维度取的预览条数: 够渲染瓦片副标题与热门榜, 又不至于一次拉全量. */
const PREVIEW = 6;
/** 收藏区块每 kind 的预览条数. */
const FAVORITE_PREVIEW = 24;
/** 热门榜条数. */
const HOT_LIMIT = 8;

type FavoriteKind = (typeof FAVORITE_FACET_KINDS)[number];

/** 每个维度的查询: 按收录量倒序, total 即该维度的分类数. */
const KIND_QUERIES = CATALOG_FACET_KINDS.map((kind) => ({
  kind,
  options: listFacetsOptions({
    path: { kind },
    query: { limit: PREVIEW, offset: 0, sort_by: "count", order: "desc" },
  }),
}));

function KindTiles() {
  const { t } = useTranslation("metadata");
  const results = useQueries({ queries: KIND_QUERIES.map((query) => query.options) });

  return (
    <div className={classes.kindGrid}>
      {KIND_QUERIES.map((query, index) => {
        const Icon = FACET_KIND_ICON[query.kind];
        const data = results[index]?.data;
        const total = data?.total ?? 0;
        const preview = (data?.items ?? [])
          .slice(0, 3)
          .map((item) => item.name)
          .join(" · ");

        return (
          <Link
            key={query.kind}
            to="/catalog/$kind"
            params={{ kind: query.kind }}
            className={classes.kindTile}
          >
            <span className={classes.kindIcon}>
              <Icon size={16} />
            </span>
            <span className={classes.kindName}>{t(`browse.kinds.${query.kind}`)}</span>
            {preview.length > 0 && (
              <span className={classes.kindSub}>
                {preview}
                {total > 3 ? " …" : ""}
              </span>
            )}
            <span className={classes.kindCount}>{t("browse.kindCount", { count: total })}</span>
          </Link>
        );
      })}
    </div>
  );
}

/** 单个 kind 的收藏列表结果. */
type FavoriteGroup = {
  items: FacetResponse[];
  pending: boolean;
};

/**
 * 收藏汇总: 各可收藏维度取一次收藏列表.
 *
 * 结果按 kind 装进 `Record<FavoriteKind, …>`, 渲染顺序由 `FAVORITE_FACET_KINDS` 驱动:
 * 新增可收藏分类时这里漏键即编译失败, 索引页不会静默漏掉该分类.
 */
function FavoriteSection() {
  const { t } = useTranslation("metadata");
  const query = { favorite: true, limit: FAVORITE_PREVIEW, offset: 0 } as const;
  const director = useQuery(listFacetsOptions({ path: { kind: "director" }, query }));
  const tag = useQuery(listFacetsOptions({ path: { kind: "tag" }, query }));
  const studio = useQuery(listFacetsOptions({ path: { kind: "studio" }, query }));
  const publisher = useQuery(listFacetsOptions({ path: { kind: "publisher" }, query }));
  const series = useQuery(listFacetsOptions({ path: { kind: "series" }, query }));
  const results: Record<FavoriteKind, FavoriteGroup> = {
    director: { items: director.data?.items ?? [], pending: director.isPending },
    tag: { items: tag.data?.items ?? [], pending: tag.isPending },
    studio: { items: studio.data?.items ?? [], pending: studio.isPending },
    publisher: { items: publisher.data?.items ?? [], pending: publisher.isPending },
    series: { items: series.data?.items ?? [], pending: series.isPending },
  };

  const groups = FAVORITE_FACET_KINDS.map((kind) => ({ kind, ...results[kind] }));
  const visible = groups.filter((group) => group.items.length > 0);
  if (groups.some((group) => group.pending) || visible.length === 0) return null;

  return (
    <>
      <div className={classes.sectionRow}>
        <span className={classes.sectionLabel}>{t("favorite.sectionTitle")}</span>
        <span className={classes.sectionLine} />
        <Link
          to="/catalog/$kind"
          params={{ kind: "tag" }}
          search={{ favorite: "true" }}
          className={classes.sectionLabel}
        >
          {t("browse.manageFavorites")} <IconArrowRight size={12} />
        </Link>
      </div>
      <div className={classes.chipWrap}>
        {visible.flatMap((group) =>
          group.items.map((facet) => (
            <Link
              key={`${group.kind}:${facet.id}`}
              to="/catalog/$kind/$facetId"
              params={{ kind: group.kind, facetId: String(facet.id) }}
              className={classes.chip}
            >
              <FacetFavoriteMark />
              {facet.name}
              <span className={classes.chipCount}>{facet.count}</span>
            </Link>
          )),
        )}
      </div>
    </>
  );
}

/** 热门分类: 各维度预览项按收录量合并排序. */
function HotSection() {
  const { t } = useTranslation("metadata");
  const results = useQueries({ queries: KIND_QUERIES.map((query) => query.options) });

  const hot = KIND_QUERIES.flatMap((query, index) =>
    (results[index]?.data?.items ?? []).map((item) => ({ kind: query.kind, item })),
  )
    .toSorted((a, b) => b.item.count - a.item.count)
    .slice(0, HOT_LIMIT);

  if (hot.length === 0) return null;

  return (
    <section className={`am-panel ${classes.hotPanel}`}>
      <div className="am-panel-head">
        <span className={classes.sectionLabel}>{t("browse.hot")}</span>
        <Text size="xs" c="dimmed" ml="auto" className="am-mono">
          {t("browse.hotHint")}
        </Text>
      </div>
      <div className={classes.hotList}>
        {hot.map(({ kind, item }) => (
          <Link
            key={`${kind}:${item.id}`}
            to="/catalog/$kind/$facetId"
            params={{ kind, facetId: String(item.id) }}
            className={classes.hotRow}
          >
            <span className={classes.kindTag}>{t(`browse.kinds.${kind}`)}</span>
            <span className={classes.hotName}>
              {item.is_favorite && (
                <Text span c="var(--am-gold)" mr={5} style={{ verticalAlign: "middle" }}>
                  <FacetFavoriteMark />
                </Text>
              )}
              {item.name}
            </span>
            <span className={classes.hotCount}>{t("browse.count", { count: item.count })}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function CatalogIndexPage() {
  const { t } = useTranslation(["metadata", "common"]);
  const results = useQueries({ queries: KIND_QUERIES.map((query) => query.options) });
  const hasData = results.some((result) => (result.data?.total ?? 0) > 0);

  return (
    <Stack gap={0}>
      <PageHead
        group="taxonomy"
        title={t("common:nav.catalog")}
        count={t("browse.kindTotal", { count: CATALOG_FACET_KINDS.length })}
        description={t("browse.subtitle")}
      />
      <div style={{ marginTop: 18 }}>
        <KindTiles />
      </div>
      <FavoriteSection />
      <HotSection />
      {!hasData && !results.some((result) => result.isPending) && (
        <div className={classes.empty}>{t("common:status.empty")}</div>
      )}
    </Stack>
  );
}
