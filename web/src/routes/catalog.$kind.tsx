import { Alert, Badge, Group, SegmentedControl, Stack, Text, TextInput } from "@mantine/core";
import { IconAlertCircleFilled } from "@tabler/icons-react";
import { IconSearchFilled } from "@/components/icons/solid";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, stripSearchParams } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { listFacetsOptions } from "@/client/@tanstack/react-query.gen";
import type { FacetKind, FacetResponse, FacetSortField } from "@/client/types.gen";
import { FilterChip } from "@/components/common/filter-chip";
import { ListPagination } from "@/components/common/list-pagination";
import { PageSizeSelect } from "@/components/common/page-size-select";
import { SortMenu } from "@/components/common/sort-menu";
import { PageHead } from "@/components/layout/page-head";
import { CatalogFacetTable } from "@/components/media/catalog-facet-table";
import { FacetRulesPanel } from "@/components/media/facet-rules-panel";
import { FacetFavoriteMark } from "@/components/media/facet-favorite-star";
import { isOneOf } from "@/lib/exhaustive";
import {
  CATALOG_FACET_KINDS,
  FACET_SORT_FIELDS,
  FAVORITE_FACET_KINDS,
  SORT_ORDERS,
} from "@/lib/exhaustive-maps";
import { useFacetRulesActions } from "@/hooks/use-facet-rules";
import { useUIStore } from "@/stores/ui";
import classes from "@/routes/catalog.module.css";

const catalogKindSearchSchema = z.object({
  q: z.string().optional(),
  view: z.enum(["cloud", "list"]).catch("list").default("list"),
  sort_by: z.enum(FACET_SORT_FIELDS).optional(),
  order: z.enum(SORT_ORDERS).optional(),
  // 三态: 省略为不限; 默认解析器不解析 'true' / 'false', 只能是字符串枚举.
  favorite: z.enum(["true", "false"]).optional(),
  page: z.coerce.number().int().min(1).catch(1).default(1),
});

export const Route = createFileRoute("/catalog/$kind")({
  validateSearch: catalogKindSearchSchema,
  search: { middlewares: [stripSearchParams({ view: "list", page: 1 })] },
  component: CatalogKindPage,
});

function chipSize(count: number, max: number): number {
  if (max <= 0) return 13;
  const t = Math.log1p(count) / Math.log1p(max);
  return Math.round(12 + t * 10);
}

function FacetChip({
  facet,
  kind,
  maxCount,
}: {
  facet: FacetResponse;
  kind: FacetKind;
  maxCount: number;
}) {
  const size = chipSize(facet.count, maxCount);
  return (
    <Link
      to="/catalog/$kind/$facetId"
      params={{ kind, facetId: String(facet.id) }}
      style={{ textDecoration: "none" }}
    >
      <Badge
        variant="light"
        size="lg"
        radius="xl"
        style={{
          fontSize: size,
          fontWeight: 500,
          paddingInline: 10 + (size - 12),
          paddingBlock: 6 + (size - 12) / 2,
          cursor: "pointer",
          textTransform: "none",
        }}
      >
        {facet.is_favorite && (
          <Text span c="yellow" mr={4} style={{ display: "inline-flex", verticalAlign: "middle" }}>
            <FacetFavoriteMark />
          </Text>
        )}
        {facet.name}
        <Text span c="dimmed" size="xs" ml={6} style={{ fontSize: Math.max(10, size - 3) }}>
          ({facet.count})
        </Text>
      </Badge>
    </Link>
  );
}

/** 收藏筛选芯片: 三态与地址参数同源, 点击已选中的一档回到「不限」. */
function CatalogKindPage() {
  const { kind: rawKind } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { t } = useTranslation(["metadata", "common"]);
  const cloudLimit = useUIStore((s) => s.pageSizes.catalogKind);
  const listLimit = useUIStore((s) => s.pageSizes.catalogList);

  const [searchInput, setSearchInput] = useState(search.q ?? "");
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const validKind = isOneOf(CATALOG_FACET_KINDS, rawKind);
  const kind: FacetKind = validKind ? rawKind : "tag";
  const rules = useFacetRulesActions(kind);
  const isList = search.view === "list";
  const limit = isList ? listLimit : cloudLimit;
  const offset = (search.page - 1) * limit;
  // 不支持收藏的分类不发该参数: 陈旧 URL 上的 favorite 不会打到 400.
  const supportsFavorite = isOneOf(FAVORITE_FACET_KINDS, kind);
  const favoriteFilter =
    search.favorite === "true" ? true : search.favorite === "false" ? false : null;

  const { data, isLoading } = useQuery({
    ...listFacetsOptions({
      path: { kind },
      query: {
        search: search.q || undefined,
        favorite: supportsFavorite ? (favoriteFilter ?? undefined) : undefined,
        offset,
        limit,
        sort_by: search.sort_by ?? "name",
        order: search.order ?? "asc",
      },
    }),
    enabled: validKind,
  });

  const maxCount = useMemo(
    () => Math.max(0, ...(data?.items.map((i) => i.count) ?? [0])),
    [data?.items],
  );

  if (!validKind) {
    return (
      <Alert color="red" icon={<IconAlertCircleFilled size={18} />}>
        {t("common:status.error")}
      </Alert>
    );
  }

  function handleSearchChange(v: string) {
    setSearchInput(v);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void navigate({ search: (prev) => ({ ...prev, q: v || undefined, page: 1 }) });
    }, 300);
  }

  function handleSort(field: FacetSortField) {
    void navigate({
      search: (prev) => {
        if ((prev.sort_by ?? "name") === field) {
          const nextOrder = (prev.order ?? "asc") === "asc" ? "desc" : "asc";
          return { ...prev, sort_by: field, order: nextOrder, page: 1 };
        }
        return {
          ...prev,
          sort_by: field,
          order: field === "count" ? "desc" : "asc",
          page: 1,
        };
      },
    });
  }

  function setFavoriteFilter(value: "true" | "false" | undefined) {
    void navigate({ search: (prev) => ({ ...prev, favorite: value, page: 1 }) });
  }

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <Stack gap="md">
      <PageHead
        group="taxonomy"
        breadcrumb={
          <>
            <Link to="/catalog">{t("browse.parent")}</Link>
            <span aria-hidden>/</span>
            <span data-current>{t(`browse.kinds.${kind}`)}</span>
          </>
        }
        title={t(`browse.kinds.${kind}`)}
        count={t("common:pagination.totalItems", { count: total })}
        description={t("browse.kindDesc")}
        actions={
          <Group gap="xs">
            <SegmentedControl
              value={search.view}
              onChange={(v) =>
                void navigate({
                  search: (prev) => ({
                    ...prev,
                    view: v === "list" ? "list" : "cloud",
                    page: 1,
                  }),
                })
              }
              data={[
                { value: "cloud", label: t("view.cloud") },
                { value: "list", label: t("view.list") },
              ]}
            />
            {!isList && (
              <SortMenu
                options={[
                  { value: "name", label: t("manage.name") },
                  { value: "count", label: t("manage.count") },
                ]}
                sortBy={search.sort_by}
                order={search.order}
                defaultSortBy="name"
                defaultOrder="asc"
                onChange={(sort_by, order) =>
                  void navigate({
                    search: (prev) => ({ ...prev, sort_by, order, page: 1 }),
                  })
                }
              />
            )}
            <PageSizeSelect
              sizeKey={isList ? "catalogList" : "catalogKind"}
              onChanged={() => void navigate({ search: (prev) => ({ ...prev, page: 1 }) })}
            />
            {/* 用户标签没有爬取规则, 不渲染入口. */}
            {kind !== "user_tag" && (
              <FacetRulesPanel
                kind={kind}
                onDeleteRules={rules.deleteRules}
                deleting={rules.deleteRulePending}
                deletedTick={rules.rulesDeletedTick}
              />
            )}
          </Group>
        }
      />

      <div className={classes.toolbar}>
        <TextInput
          className={classes.search}
          value={searchInput}
          onChange={(e) => handleSearchChange(e.currentTarget.value)}
          placeholder={t("browse.searchPlaceholder")}
          leftSection={<IconSearchFilled size={16} />}
        />
        {supportsFavorite ? (
          <>
            <FilterChip
              active={favoriteFilter == null}
              label={t("favorite.filterAny")}
              onClick={() => setFavoriteFilter(undefined)}
            />
            <FilterChip
              active={favoriteFilter === true}
              label={t("favorite.filterYes")}
              onClick={() => setFavoriteFilter(favoriteFilter === true ? undefined : "true")}
            />
            <FilterChip
              active={favoriteFilter === false}
              label={t("favorite.filterNo")}
              onClick={() => setFavoriteFilter(favoriteFilter === false ? undefined : "false")}
            />
          </>
        ) : null}
      </div>

      {isList ? (
        <CatalogFacetTable
          // 可见集合变了就清空多选, 但组件不重挂载: 局部状态 (新建标签名) 不该被筛选动作抹掉.
          selectionScope={`${kind}:${search.q ?? ""}:${supportsFavorite ? (search.favorite ?? "") : ""}:${search.sort_by ?? "name"}:${search.order ?? "asc"}`}
          kind={kind}
          items={data?.items ?? []}
          isLoading={isLoading}
          total={total}
          page={search.page}
          sortBy={search.sort_by}
          order={search.order}
          onPageChange={(page) => void navigate({ search: (prev) => ({ ...prev, page }) })}
          onSort={handleSort}
        />
      ) : (
        <>
          <Group gap="sm" align="center">
            {(data?.items ?? []).map((facet) => (
              <FacetChip key={facet.id} facet={facet} kind={kind} maxCount={maxCount} />
            ))}
          </Group>

          {!isLoading && (data?.items.length ?? 0) === 0 && (
            <Text c="dimmed" size="sm" ta="center" py="xl">
              {t("common:status.empty")}
            </Text>
          )}

          {totalPages > 1 && (
            <Group justify="center" mt="md">
              <ListPagination
                totalPages={totalPages}
                page={search.page}
                onChange={(page) => void navigate({ search: (prev) => ({ ...prev, page }) })}
              />
            </Group>
          )}
        </>
      )}
    </Stack>
  );
}
