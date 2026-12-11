import { PageHead } from "@/components/layout/page-head";
import {
  Badge,
  Button,
  Group,
  type MantineColor,
  SegmentedControl,
  TextInput,
} from "@mantine/core";
import {
  IconArrowRight,
  IconFilterFilled,
  IconLayoutGridFilled,
  IconSearchFilled,
  IconTableFilled,
} from "@/components/icons/solid";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, stripSearchParams } from "@tanstack/react-router";
import type { ParseKeys } from "i18next";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { listActorsInfiniteOptions, listActorsOptions } from "@/client/@tanstack/react-query.gen";
import type { ActorGender, ActorResponse, ActorSortField } from "@/client/types.gen";
import { BrowseFilterChip, BrowseFilterSummary } from "@/components/common/browse-filter-summary";
import { BrowsePageShell } from "@/components/common/browse-page-shell";
import { InfiniteScrollSentinel } from "@/components/common/infinite-scroll-sentinel";
import { FilterChip } from "@/components/common/filter-chip";
import { ListDefaultActions } from "@/components/common/list-default-actions";
import { PageSizeSelect } from "@/components/common/page-size-select";
import { SortMenu } from "@/components/common/sort-menu";
import { ActorFilterControls } from "@/components/media/actor-filter-controls";
import { ActorGrid } from "@/components/media/actor-grid";
import { ActorTable } from "@/components/media/actor-table";
import { FacetRulesPanel } from "@/components/media/facet-rules-panel";
import { BrowseAppliedFacetGroup } from "@/components/media/browse-applied-facet-group";
import { ProxyImage } from "@/components/media/proxy-image";
import { useFacetRulesActions } from "@/hooks/use-facet-rules";
import { useNarrowViewport } from "@/hooks/use-narrow-viewport";
import { useResettingState } from "@/hooks/use-resetting-state";
import {
  ACTOR_GENDERS,
  ACTOR_RANGE_FILTERS,
  type ActorFilterKey,
  type ActorFilterPatch,
  type ActorRangeFilter,
  actorFilterValuesFromSearch,
  actorListQueryFromSearch,
  actorsBrowseSearchSchema,
  clearActorBrowseFilters,
  clearActorFilterKeys,
  DEFAULT_ACTOR_GENDER_FILTER,
  formatActorRangeChip,
  hasActiveActorFilters,
  hasNonDefaultActorFilters,
  mergeActorFilterPatch,
  normalizeActorUserTagFilter,
  rangeValue,
} from "@/lib/actors/browse";
import { exhaustiveRecord } from "@/lib/exhaustive";
import { ACTOR_SORT_FIELDS } from "@/lib/exhaustive-maps";
import { ageFromBirthday } from "@/lib/format-birthday";
import { BROWSE_GC_TIME, GRID_PREFETCH_MARGIN, nextOffsetPageParam } from "@/lib/infinite-list";
import { actorListDefaults } from "@/lib/nav-defaults";
import { proxyImageUrl } from "@/lib/utils";
import { useUIStore } from "@/stores/ui";
import classes from "./actors.module.css";

const ACTOR_SORT_I18N_KEY = exhaustiveRecord<ActorSortField>()({
  name: "manage.name",
  count: "manage.count",
  updated_at: "columns.updated",
  has_image: "actors.hasImage",
  birthday: "browse.person.birthday",
  height: "browse.person.height",
  bust: "browse.person.bust",
  waist: "browse.person.waist",
  hip: "browse.person.hip",
  cup: "browse.person.cup",
} as const satisfies Record<ActorSortField, ParseKeys<"metadata">>);

const GENDER_I18N = {
  female: "browse.person.genderFemale",
  male: "browse.person.genderMale",
  unknown: "browse.person.genderUnknown",
} as const satisfies Record<ActorGender, ParseKeys<"metadata">>;

const ACTOR_RANGE_COLOR = {
  birthday_min: "gray",
  height_min: "indigo",
  cup_min: "violet",
  bust_min: "pink",
  waist_min: "teal",
  hip_min: "lime",
} satisfies Record<ActorRangeFilter["min"], MantineColor>;

export const Route = createFileRoute("/actors/")({
  validateSearch: actorsBrowseSearchSchema.transform(normalizeActorUserTagFilter),
  search: {
    middlewares: [
      ({ search, next }) => normalizeActorUserTagFilter(next(search)),
      stripSearchParams({
        view: "grid",
        page: 1,
        sort_by: "count",
        order: "desc",
        gender: [...DEFAULT_ACTOR_GENDER_FILTER],
      }),
    ],
  },
  component: ActorsIndexPage,
});

/** 头像墙每批条数 - 与片库 grid 一样固定 chunk, 不暴露页大小控件. */
const GRID_CHUNK = 30;

/** 焦点演员取当前已加载数据中作品最多者; 同数按 id 升序, 保证每次渲染一致. */
function pickSpotlightActor(items: readonly ActorResponse[]): ActorResponse | null {
  let best: ActorResponse | null = null;
  for (const item of items) {
    if (best == null) {
      best = item;
      continue;
    }
    const bestCount = best.count ?? 0;
    const itemCount = item.count ?? 0;
    if (itemCount > bestCount || (itemCount === bestCount && item.id < best.id)) {
      best = item;
    }
  }
  return best;
}

function ActorSpotlight({ actor }: { actor: ActorResponse }) {
  const { t } = useTranslation("metadata");
  const imageUrl = proxyImageUrl(actor.image_urls?.[0]);
  const age = ageFromBirthday(actor.birthday);
  const alias = actor.aliases?.find((value) => value.trim().length > 0);
  const birthdayLabel = actor.birthday
    ? age != null
      ? t("actors.birthdayWithAge", { date: actor.birthday, age })
      : actor.birthday
    : null;
  const stats = [
    actor.count != null ? t("actors.worksCount", { count: actor.count }) : null,
    birthdayLabel,
    actor.height != null ? t("browse.person.cm", { value: actor.height }) : null,
  ].filter((value): value is string => value != null);

  return (
    <div className={classes.spotlight}>
      {imageUrl != null && (
        <ProxyImage
          src={imageUrl}
          alt=""
          referrerPolicy="no-referrer"
          className={classes.spotlightBg}
        />
      )}
      <div className={classes.spotlightGlow} aria-hidden />
      <div className={classes.spotlightBody}>
        <div className={classes.spotlightAvatar}>
          {imageUrl != null ? (
            <ProxyImage
              src={imageUrl}
              alt={actor.name}
              referrerPolicy="no-referrer"
              className={classes.spotlightAvatarImage}
            />
          ) : (
            <span className={classes.spotlightAvatarFallback}>{actor.name.slice(0, 1)}</span>
          )}
        </div>
        <div className={classes.spotlightInfo}>
          <div className={classes.spotlightEyebrow}>{t("actors.spotlight")}</div>
          <div className={classes.spotlightName}>
            {actor.name}
            {alias != null && <span className={classes.spotlightAlias}>{alias}</span>}
          </div>
          {stats.length > 0 && (
            <div className={classes.spotlightStats}>
              {stats.map((stat, index) => (
                <Fragment key={stat}>
                  {index > 0 && <span className={classes.dotsep} aria-hidden />}
                  <span>{stat}</span>
                </Fragment>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className={classes.spotlightSide}>
        {actor.count != null && (
          <div className={classes.kpi}>
            <span className={classes.kpiValue}>{actor.count}</span>
            <span className={classes.kpiLabel}>{t("actors.works")}</span>
          </div>
        )}
        {age != null && (
          <div className={classes.kpi}>
            <span className={classes.kpiValue}>{age}</span>
            <span className={classes.kpiLabel}>{t("actors.age")}</span>
          </div>
        )}
        <Link
          to="/actors/$actorId"
          params={{ actorId: String(actor.id) }}
          className={classes.primaryLink}
        >
          <IconArrowRight size={15} />
          {t("actors.viewProfile")}
        </Link>
      </div>
    </div>
  );
}

function ActorsIndexPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { t, i18n } = useTranslation(["metadata", "common", "savedQueries"]);
  const listLimit = useUIStore((s) => s.pageSizes.actorsList);

  const filters = actorFilterValuesFromSearch(search);
  const hasActorFilters = hasActiveActorFilters(filters);
  const hasActiveFilters = hasActorFilters || search.saved_query_id != null || Boolean(search.q);
  const hasNonDefaultFilters =
    (hasActorFilters && hasNonDefaultActorFilters(filters)) || search.saved_query_id != null;

  const [filterReset, setFilterReset] = useState(0);
  const [searchInput, setSearchInput] = useResettingState(() => search.q ?? "", search.q);
  const hasFiltersToClear = hasActiveFilters || Boolean(searchInput);
  const [initialAdvancedOpen] = useState(hasNonDefaultFilters);
  const advancedOpen = useUIStore((s) => s.browseFilterOpen.actors) ?? initialAdvancedOpen;
  const setBrowseFilterOpen = useUIStore((s) => s.setBrowseFilterOpen);
  const narrowViewport = useNarrowViewport("md");
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(debounceRef.current), []);

  const isList = search.view === "list";
  const offset = (search.page - 1) * listLimit;
  const listQueryParams = actorListQueryFromSearch(search);

  // list 仅 list 视图订阅; grid 不再并行预热, 避免和无限滚动/头像抢连接.
  const listQuery = useQuery({
    ...listActorsOptions({
      query: {
        ...listQueryParams,
        offset,
        limit: listLimit,
      },
    }),
    enabled: isList,
  });

  const gridQuery = useInfiniteQuery({
    ...listActorsInfiniteOptions({
      query: {
        ...listQueryParams,
        limit: GRID_CHUNK,
      },
    }),
    enabled: !isList,
    initialPageParam: 0,
    getNextPageParam: nextOffsetPageParam,
    gcTime: BROWSE_GC_TIME,
  });

  const listItems = listQuery.data?.items ?? [];
  const listTotal = listQuery.data?.total ?? 0;
  const gridItems = useMemo(
    () => gridQuery.data?.pages.flatMap((p) => p.items) ?? [],
    [gridQuery.data],
  );
  const gridTotal = gridQuery.data?.pages[0]?.total ?? 0;
  const total = isList ? listTotal : gridTotal;

  const spotlightActor = useMemo(
    () => (isList ? null : pickSpotlightActor(gridItems)),
    [gridItems, isList],
  );
  const genderFilter = filters.gender;
  const isGenderAll = genderFilter.length === 0;
  const isGenderFemale = genderFilter.length === 1 && genderFilter[0] === "female";
  const isGenderMale = genderFilter.length === 1 && genderFilter[0] === "male";

  function handleSearchChange(v: string) {
    setSearchInput(v);
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      debounceRef.current = undefined;
      void navigate({
        search: (prev) => ({ ...prev, q: v || undefined, page: 1 }),
      });
    }, 300);
  }

  function resetSearchInput() {
    clearTimeout(debounceRef.current);
    debounceRef.current = undefined;
    setSearchInput("");
  }

  function clearSearch() {
    resetSearchInput();
    void navigate({ search: (prev) => ({ ...prev, q: undefined, page: 1 }) });
  }

  function clearFilters() {
    resetSearchInput();
    setFilterReset((key) => key + 1);
    void navigate({ search: clearActorBrowseFilters });
  }

  function onSort(field: ActorSortField) {
    void navigate({
      search: (prev) => {
        if (prev.sort_by === field) {
          const nextOrder = prev.order === "asc" ? "desc" : "asc";
          return { ...prev, sort_by: field, order: nextOrder, page: 1 };
        }
        return {
          ...prev,
          sort_by: field,
          order:
            field === "count" || field === "has_image" || field === "updated_at" ? "desc" : "asc",
          page: 1,
        };
      },
    });
  }

  function applyFilterPatch(patch: ActorFilterPatch) {
    void navigate({
      search: (prev) => mergeActorFilterPatch(prev, patch),
    });
  }

  function clearFilterKeys(keys: readonly ActorFilterKey[]) {
    void navigate({
      search: (prev) => clearActorFilterKeys(prev, keys),
    });
  }

  const viewSwitch = (
    <SegmentedControl
      value={search.view}
      onChange={(v) =>
        void navigate({
          search: (prev) => ({
            ...prev,
            view: v === "list" ? "list" : "grid",
            page: 1,
          }),
        })
      }
      data={[
        {
          value: "grid",
          label: (
            <Group gap={6} wrap="nowrap">
              <IconLayoutGridFilled size={14} />
              {t("view.grid")}
            </Group>
          ),
        },
        {
          value: "list",
          label: (
            <Group gap={6} wrap="nowrap">
              <IconTableFilled size={14} />
              {t("view.table")}
            </Group>
          ),
        },
      ]}
    />
  );

  const sortMenu = !isList ? (
    <SortMenu
      options={ACTOR_SORT_FIELDS.map((f) => ({
        value: f,
        label: t(ACTOR_SORT_I18N_KEY[f]),
      }))}
      sortBy={search.sort_by}
      order={search.order}
      defaultSortBy="count"
      defaultOrder="desc"
      onChange={(nextSortBy, nextOrder) =>
        void navigate({
          search: (prev) => ({
            ...prev,
            sort_by: nextSortBy,
            order: nextOrder,
            page: 1,
          }),
        })
      }
    />
  ) : null;

  const activeFilterCount =
    (isGenderAll ? 0 : 1) +
    (filters.has_image != null ? 1 : 0) +
    (filters.has_person != null ? 1 : 0) +
    (filters.user_tag_id?.length ? 1 : 0) +
    ACTOR_RANGE_FILTERS.filter(
      (range) => rangeValue(filters, range.min) != null || rangeValue(filters, range.max) != null,
    ).length +
    (filters.birthplace != null ? 1 : 0);

  const filterButton = (
    <Button
      variant={advancedOpen ? "light" : "default"}
      aria-expanded={advancedOpen}
      onClick={() => setBrowseFilterOpen("actors", !advancedOpen)}
      leftSection={<IconFilterFilled size={15} />}
      rightSection={
        activeFilterCount > 0 ? (
          <Badge size="xs" variant="light" radius="sm">
            {activeFilterCount}
          </Badge>
        ) : undefined
      }
    >
      {t("search.filter")}
    </Button>
  );

  const rules = useFacetRulesActions("actor");

  const defaultActions = (
    <>
      <ListDefaultActions update={{ key: "actors", value: actorListDefaults(search) }} />
      {/* 规则入口只在列表视图有用: 它改的是爬取侧别名, 与网格视图的浏览无关. */}
      {isList && (
        <FacetRulesPanel
          kind="actor"
          onDeleteRules={rules.deleteRules}
          deleting={rules.deleteRulePending}
          deletedTick={rules.rulesDeletedTick}
        />
      )}
    </>
  );

  const quickFilters = !isList ? (
    <div className={classes.quickFilters}>
      <FilterChip
        label={t("actors.chipAll")}
        active={isGenderAll}
        onClick={() => applyFilterPatch({ gender: [] })}
      />
      <FilterChip
        label={t("actors.chipFemale")}
        active={isGenderFemale}
        onClick={() => applyFilterPatch({ gender: ["female"] })}
      />
      <FilterChip
        label={t("actors.chipMale")}
        active={isGenderMale}
        onClick={() => applyFilterPatch({ gender: ["male"] })}
      />
      <FilterChip
        label={t("actors.filterHasImage")}
        active={filters.has_image === "true"}
        onClick={() =>
          applyFilterPatch({
            has_image: filters.has_image === "true" ? undefined : "true",
          })
        }
      />
      <FilterChip
        label={t("actors.filterHasPerson")}
        active={filters.has_person === "true"}
        onClick={() =>
          applyFilterPatch({
            has_person: filters.has_person === "true" ? undefined : "true",
          })
        }
      />
    </div>
  ) : null;

  return (
    <BrowsePageShell
      fill={isList}
      title={
        <PageHead
          group="people"
          title={t("actors.title")}
          count={t("actors.totalCount", { count: total.toLocaleString(i18n.language) })}
          description={t("actors.description")}
        />
      }
      viewSwitch={narrowViewport ? viewSwitch : undefined}
      actions={
        <Group gap="sm" wrap="wrap">
          {narrowViewport ? null : viewSwitch}
          {narrowViewport ? null : sortMenu}
          {narrowViewport ? null : filterButton}
          {defaultActions}
        </Group>
      }
      search={
        <TextInput
          value={searchInput}
          onChange={(e) => handleSearchChange(e.currentTarget.value)}
          placeholder={t("actors.searchPlaceholder")}
          leftSection={<IconSearchFilled size={16} />}
          w="100%"
        />
      }
      extras={narrowViewport ? sortMenu : quickFilters}
      pageSize={
        isList ? (
          <PageSizeSelect
            sizeKey="actorsList"
            onChanged={() => void navigate({ search: (prev) => ({ ...prev, page: 1 }) })}
          />
        ) : undefined
      }
      filterPanel={
        <ActorFilterControls
          key={filterReset}
          opened={narrowViewport || advancedOpen}
          filters={filters}
          onChange={applyFilterPatch}
        />
      }
      onClearFilters={hasFiltersToClear ? clearFilters : undefined}
    >
      {narrowViewport ? quickFilters : null}
      {hasFiltersToClear && (
        <BrowseFilterSummary onClear={clearFilters}>
          {search.q && (
            <BrowseFilterChip
              label={`${t("search.keyword")}: ${search.q}`}
              onRemove={clearSearch}
            />
          )}
          {search.saved_query_id != null && (
            <BrowseFilterChip
              color="violet"
              label={`${t("common:nav.savedQueries")}: #${search.saved_query_id}`}
              onRemove={() =>
                void navigate({
                  search: (prev) => ({ ...prev, saved_query_id: undefined, page: 1 }),
                })
              }
              href={`/saved-queries/${search.saved_query_id}`}
              linkLabel={t("savedQueries:openData")}
            />
          )}
          {ACTOR_GENDERS.filter((g) => filters.gender.includes(g)).map((g) => (
            <BrowseFilterChip
              key={g}
              color="grape"
              label={t(GENDER_I18N[g])}
              onRemove={() => applyFilterPatch({ gender: filters.gender.filter((x) => x !== g) })}
            />
          ))}
          {filters.has_person != null && (
            <BrowseFilterChip
              color="cyan"
              label={
                filters.has_person === "true"
                  ? t("actors.filterHasPerson")
                  : t("actors.filterNoPerson")
              }
              onRemove={() => applyFilterPatch({ has_person: undefined })}
            />
          )}
          {filters.has_image != null && (
            <BrowseFilterChip
              color="blue"
              label={
                filters.has_image === "true"
                  ? t("actors.filterHasImage")
                  : t("actors.filterNoImage")
              }
              onRemove={() => applyFilterPatch({ has_image: undefined })}
            />
          )}
          {!!filters.user_tag_id?.length && (
            <BrowseAppliedFacetGroup
              kind="user_tag"
              ids={filters.user_tag_id}
              label={t("detail.userTags")}
              match={filters.user_tag_id.length > 1 ? (filters.user_tag_match ?? "all") : undefined}
              onRemoveAll={() => applyFilterPatch({ user_tag_id: undefined })}
              onRemove={(id) =>
                void navigate({
                  search: (prev) =>
                    mergeActorFilterPatch(prev, {
                      user_tag_id: prev.user_tag_id?.filter((tagId) => tagId !== id),
                    }),
                })
              }
            />
          )}
          {ACTOR_RANGE_FILTERS.map((range) => {
            const min = rangeValue(filters, range.min);
            const max = rangeValue(filters, range.max);
            if (min == null && max == null) return null;
            return (
              <BrowseFilterChip
                key={range.min}
                color={ACTOR_RANGE_COLOR[range.min]}
                label={formatActorRangeChip(t(range.labelKey), min, max)}
                onRemove={() => clearFilterKeys([range.min, range.max])}
              />
            );
          })}
          {filters.birthplace != null && (
            <BrowseFilterChip
              color="orange"
              label={`${t("browse.person.birthplace")}: ${filters.birthplace}`}
              onRemove={() => clearFilterKeys(["birthplace"])}
            />
          )}
        </BrowseFilterSummary>
      )}
      {spotlightActor != null && <ActorSpotlight actor={spotlightActor} />}
      {isList ? (
        <ActorTable
          selectionScope={JSON.stringify(listQueryParams)}
          items={listItems}
          isLoading={listQuery.isLoading}
          total={listTotal}
          page={search.page}
          sortBy={search.sort_by}
          order={search.order}
          onPageChange={(page) => void navigate({ search: (prev) => ({ ...prev, page }) })}
          onSort={onSort}
        />
      ) : (
        <>
          <ActorGrid
            items={gridItems}
            loading={gridQuery.isLoading && gridItems.length === 0}
            emptyMessage={t("actors.empty")}
          />
          {gridItems.length > 0 && (
            <InfiniteScrollSentinel
              hasNextPage={Boolean(gridQuery.hasNextPage)}
              isFetchingNextPage={gridQuery.isFetchingNextPage}
              fetchNextPage={gridQuery.fetchNextPage}
              prefetchMargin={GRID_PREFETCH_MARGIN}
              loadedCount={gridItems.length}
              totalCount={gridTotal}
              loadedLabel={t("common:pagination.loadedOfTotal", {
                loaded: gridItems.length,
                total: gridTotal,
              })}
            />
          )}
        </>
      )}
    </BrowsePageShell>
  );
}
