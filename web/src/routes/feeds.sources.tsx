import { PageHead } from "@/components/layout/page-head";
import { ActionIcon, Box, Button, Group, Modal, TextInput } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconFilterFilled,
  IconPlusFilled,
  IconRss,
  IconSearchFilled,
  IconXFilled,
} from "@/components/icons/solid";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, stripSearchParams } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import {
  createFeedMutation,
  listAllFeedItemsQueryKey,
  listFeedsOptions,
  listFeedsQueryKey,
  updateFeedMutation,
} from "@/client/@tanstack/react-query.gen";
import type { FeedResponse } from "@/client/types.gen";
import { FilterChip } from "@/components/common/filter-chip";
import { PageSizeSelect } from "@/components/common/page-size-select";
import {
  emptyFeedForm,
  FeedFormFields,
  feedFormCanSubmit,
  feedFormFromResponse,
  feedFormToBody,
  type FeedFormState,
} from "@/components/feeds/feed-form";
import { FeedSourceFilterControls } from "@/components/feeds/feed-source-filters";
import { FeedSourceInsights } from "@/components/feeds/feed-source-insights";
import { FeedSourcesTable } from "@/components/feeds/feed-sources-table";
import { OpmlImportButton } from "@/components/feeds/opml-import";
import { APP_SHELL_MAIN_HEIGHT } from "@/components/layout/app-shell-metrics";
import { useResettingState } from "@/hooks/use-resetting-state";
import { extractErrorMessage } from "@/lib/api-error";
import { SORT_ORDERS } from "@/lib/exhaustive-maps";
import {
  FEED_SOURCE_SORT_FIELDS,
  FEED_SOURCE_TRI_FILTERS,
  type FeedSourceFilters,
  type FeedSourceSortField,
  filterFeedSources,
  hasActiveFeedSourceFilters,
  sortFeedSources,
  uniqueFeedGroups,
} from "@/lib/feeds/groups";
import { useUIStore } from "@/stores/ui";
import classes from "./feeds.sources.module.css";

const EMPTY_FEEDS: FeedResponse[] = [];

const sourcesSearchSchema = z.object({
  q: z.string().optional(),
  feed: z.coerce.number().int().positive().optional(),
  enabled: z.enum(FEED_SOURCE_TRI_FILTERS).optional(),
  auto_enqueue: z.enum(FEED_SOURCE_TRI_FILTERS).optional(),
  sort_by: z.enum(FEED_SOURCE_SORT_FIELDS).catch("group").default("group"),
  order: z.enum(SORT_ORDERS).catch("asc").default("asc"),
  page: z.coerce.number().int().min(1).catch(1).default(1),
});

export const Route = createFileRoute("/feeds/sources")({
  validateSearch: sourcesSearchSchema,
  search: { middlewares: [stripSearchParams({ page: 1, sort_by: "group", order: "asc" })] },
  component: FeedSourcesPage,
});

function ActiveFilterChip({ label, onClear }: { label: string; onClear: () => void }) {
  const { t } = useTranslation("common");
  return (
    <Group gap={4} wrap="nowrap" className={classes.chip} data-active="true">
      <span>{label}</span>
      <ActionIcon
        size="xs"
        variant="subtle"
        color="gray"
        onClick={onClear}
        aria-label={t("actions.clear")}
      >
        <IconXFilled size={12} />
      </ActionIcon>
    </Group>
  );
}

function FeedSourcesPage() {
  const { t } = useTranslation(["feeds", "common"]);
  const queryClient = useQueryClient();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data, isLoading } = useQuery(listFeedsOptions());
  const feeds = data?.items ?? EMPTY_FEEDS;
  const groupOptions = useMemo(() => uniqueFeedGroups(feeds), [feeds]);
  const limit = useUIStore((s) => s.pageSizes.feedSources);
  const [searchInput, setSearchInput] = useResettingState(() => search.q ?? "", search.q);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const locatedKeyRef = useRef("");
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<FeedFormState>(emptyFeedForm);
  const [editing, setEditing] = useState<FeedResponse | null>(null);
  const [editForm, setEditForm] = useState<FeedFormState>(emptyFeedForm);

  const filters: FeedSourceFilters = {
    enabled: search.enabled,
    auto_enqueue: search.auto_enqueue,
  };
  const hasFilters = hasActiveFeedSourceFilters(filters);
  const activeFilterCount = [filters.enabled, filters.auto_enqueue].filter(
    (value) => value != null,
  ).length;
  const [advancedOpen, setAdvancedOpen] = useState(hasFilters);

  const filtered = useMemo(() => {
    const matched = filterFeedSources(feeds, search.q ?? "", {
      enabled: search.enabled,
      auto_enqueue: search.auto_enqueue,
    });
    return sortFeedSources(matched, search.sort_by, search.order);
  }, [feeds, search.auto_enqueue, search.enabled, search.order, search.q, search.sort_by]);
  const total = filtered.length;
  const offset = (search.page - 1) * limit;
  const pageItems = filtered.slice(offset, offset + limit);
  // 可见集合的标识: 由筛选与排序派生, 变化时清空多选.
  const selectionScope = JSON.stringify({
    q: search.q ?? "",
    enabled: search.enabled ?? "",
    auto_enqueue: search.auto_enqueue ?? "",
    sort_by: search.sort_by,
    order: search.order,
  });
  const locateKey =
    search.feed == null
      ? ""
      : [
          search.feed,
          search.q ?? "",
          search.enabled ?? "",
          search.auto_enqueue ?? "",
          search.sort_by,
          search.order,
          String(limit),
        ].join(":");

  useEffect(() => {
    if (search.feed == null || isLoading) {
      if (search.feed == null) {
        locatedKeyRef.current = "";
      }
      return;
    }
    if (locatedKeyRef.current === locateKey) {
      return;
    }
    locatedKeyRef.current = locateKey;
    const index = filtered.findIndex((feed) => feed.id === search.feed);
    if (index < 0) {
      return;
    }
    const targetPage = Math.floor(index / limit) + 1;
    if (targetPage !== search.page) {
      void navigate({ search: (prev) => ({ ...prev, page: targetPage }) });
    }
  }, [filtered, isLoading, limit, locateKey, navigate, search.feed, search.page]);

  function openCreate(source?: FeedResponse) {
    setCreateForm(
      source == null
        ? emptyFeedForm()
        : {
            ...feedFormFromResponse(source),
            name: source.name ? t("common:copyName", { name: source.name }) : "",
          },
    );
    setCreateOpen(true);
  }

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: listFeedsQueryKey() });
    void queryClient.invalidateQueries({ queryKey: listAllFeedItemsQueryKey() });
  }

  function patchSearch(
    patch: Partial<{
      q: string | undefined;
      feed: number | undefined;
      enabled: FeedSourceFilters["enabled"];
      auto_enqueue: FeedSourceFilters["auto_enqueue"];
      sort_by: FeedSourceSortField;
      order: "asc" | "desc";
      page: number;
    }>,
  ) {
    void navigate({ search: (prev) => ({ ...prev, ...patch }) });
  }

  function handleSearchChange(value: string) {
    setSearchInput(value);
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }
    debounceRef.current = setTimeout(() => {
      patchSearch({
        q: value.trim() === "" ? undefined : value,
        feed: undefined,
        page: 1,
      });
    }, 300);
  }

  const createMutation = useMutation({
    ...createFeedMutation(),
    onSuccess: () => {
      notifications.show({ message: t("common:toast.feedCreated"), color: "blue" });
      setCreateOpen(false);
      setCreateForm(emptyFeedForm());
      invalidate();
    },
    onError: (err) =>
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      }),
  });
  const updateMutation = useMutation({
    ...updateFeedMutation(),
    onSuccess: () => {
      notifications.show({ message: t("common:toast.feedUpdated"), color: "blue" });
      setEditing(null);
      invalidate();
    },
    onError: (err) =>
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      }),
  });

  const enabledCount = feeds.filter((feed) => feed.enabled).length;
  const autoCount = feeds.filter((feed) => feed.auto_enqueue).length;
  const healthyCount = feeds.filter(
    (feed) => feed.enabled && (feed.last_error == null || feed.last_error === ""),
  ).length;

  return (
    <>
      <Box component="div" className={classes.page} style={{ height: APP_SHELL_MAIN_HEIGHT }}>
        <PageHead
          group="feeds"
          title={t("manageTitle")}
          count={t("sourcesCount", { total: feeds.length, healthy: healthyCount })}
          description={t("sourcesDescription")}
          actions={
            <Group gap="sm">
              <OpmlImportButton
                existingUrls={new Set(feeds.map((feed) => feed.url))}
                groupOptions={groupOptions}
                onImported={invalidate}
              />
              <Button leftSection={<IconPlusFilled size={16} />} onClick={() => openCreate()}>
                {t("newFeed")}
              </Button>
            </Group>
          }
        />

        <Group gap="md" mt="md" style={{ minWidth: 0 }}>
          <div className={classes.toolbar}>
            <TextInput
              className={classes.search}
              value={searchInput}
              onChange={(event) => handleSearchChange(event.currentTarget.value)}
              placeholder={t("searchSources")}
              leftSection={<IconSearchFilled size={16} />}
            />
            <FilterChip
              label={t("filter.all")}
              count={feeds.length}
              active={filters.enabled == null && filters.auto_enqueue == null}
              onClick={() => patchSearch({ enabled: undefined, auto_enqueue: undefined, page: 1 })}
            />
            <FilterChip
              label={t("filter.enabled")}
              count={enabledCount}
              active={filters.enabled === "true"}
              onClick={() =>
                patchSearch({
                  enabled: filters.enabled === "true" ? undefined : "true",
                  page: 1,
                })
              }
            />
            <FilterChip
              label={t("filter.autoEnqueueShort")}
              count={autoCount}
              active={filters.auto_enqueue === "true"}
              onClick={() =>
                patchSearch({
                  auto_enqueue: filters.auto_enqueue === "true" ? undefined : "true",
                  page: 1,
                })
              }
            />
            <FilterChip
              label={t("filter.title")}
              icon={<IconFilterFilled size={13} />}
              count={activeFilterCount > 0 ? activeFilterCount : undefined}
              active={advancedOpen || hasFilters}
              onClick={() => setAdvancedOpen((open) => !open)}
            />
            <span className={classes.grow} />
            <PageSizeSelect sizeKey="feedSources" onChanged={() => patchSearch({ page: 1 })} />
            <span className={classes.summary}>{t("sourcesSummary", { count: total })}</span>
          </div>
        </Group>

        <div className={classes.filters}>
          <FeedSourceFilterControls
            opened={advancedOpen}
            values={filters}
            onChange={(next) =>
              patchSearch({ enabled: next.enabled, auto_enqueue: next.auto_enqueue, page: 1 })
            }
          />
        </div>

        {hasFilters && (filters.enabled === "false" || filters.auto_enqueue === "false") && (
          <Group gap="xs" mt="xs">
            {filters.enabled === "false" && (
              <ActiveFilterChip
                label={`${t("fields.enabled")}: ${t("filter.disabled")}`}
                onClear={() => patchSearch({ enabled: undefined, page: 1 })}
              />
            )}
            {filters.auto_enqueue === "false" && (
              <ActiveFilterChip
                label={`${t("fields.autoEnqueue")}: ${t("filter.discoverOnly")}`}
                onClear={() => patchSearch({ auto_enqueue: undefined, page: 1 })}
              />
            )}
          </Group>
        )}

        <div className={classes.body} style={{ marginTop: 12 }}>
          {!isLoading && total === 0 ? (
            <div className={classes.empty}>
              <span className={classes.emptyIcon}>
                <IconRss size={18} />
              </span>
              <span className={classes.emptyTitle}>
                {feeds.length === 0 ? t("empty") : t("sourcesEmptyFiltered")}
              </span>
              <span className={classes.emptyHint}>
                {feeds.length === 0 ? t("sourcesEmptyHint") : t("sourcesDescription")}
              </span>
              {feeds.length === 0 ? (
                // 页头已有主行动, 空态里的同一个动作退为次级, 每屏只留一个 Primary.
                <Button
                  size="sm"
                  variant="default"
                  leftSection={<IconPlusFilled size={14} />}
                  onClick={() => openCreate()}
                >
                  {t("newFeed")}
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="default"
                  onClick={() =>
                    patchSearch({ enabled: undefined, auto_enqueue: undefined, page: 1 })
                  }
                >
                  {t("filter.clear")}
                </Button>
              )}
            </div>
          ) : (
            <FeedSourcesTable
              selectionScope={selectionScope}
              items={pageItems}
              isLoading={isLoading}
              total={total}
              page={search.page}
              sortBy={search.sort_by}
              order={search.order}
              onPageChange={(page) => patchSearch({ page })}
              onSort={(field) => {
                if (search.sort_by === field) {
                  patchSearch({ order: search.order === "asc" ? "desc" : "asc", page: 1 });
                  return;
                }
                patchSearch({
                  sort_by: field,
                  order: field === "last_fetch" || field === "enabled" ? "desc" : "asc",
                  page: 1,
                });
              }}
              highlightId={search.feed}
              footer={<FeedSourceInsights />}
              onEdit={(feed) => {
                setEditing(feed);
                setEditForm(feedFormFromResponse(feed));
              }}
              onCopyConfig={openCreate}
            />
          )}
        </div>
      </Box>

      <Modal
        opened={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t("newFeed")}
        size="lg"
        centered
      >
        <FeedFormFields form={createForm} onChange={setCreateForm} groupOptions={groupOptions} />
        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={() => setCreateOpen(false)}>
            {t("common:actions.cancel")}
          </Button>
          <Button
            loading={createMutation.isPending}
            disabled={!feedFormCanSubmit(createForm)}
            onClick={() => createMutation.mutate({ body: feedFormToBody(createForm) })}
          >
            {t("common:actions.save")}
          </Button>
        </Group>
      </Modal>

      <Modal
        opened={editing != null}
        onClose={() => setEditing(null)}
        title={t("editFeed")}
        size="lg"
        centered
      >
        <FeedFormFields form={editForm} onChange={setEditForm} groupOptions={groupOptions} />
        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={() => setEditing(null)}>
            {t("common:actions.cancel")}
          </Button>
          <Button
            loading={updateMutation.isPending}
            disabled={editing == null || !feedFormCanSubmit(editForm)}
            onClick={() => {
              if (editing == null) {
                return;
              }
              updateMutation.mutate({
                path: { feed_id: editing.id },
                body: feedFormToBody(editForm),
              });
            }}
          >
            {t("common:actions.save")}
          </Button>
        </Group>
      </Modal>
    </>
  );
}
