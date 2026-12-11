import {
  ActionIcon,
  Box,
  Button,
  Checkbox,
  Drawer,
  Group,
  Stack,
  Switch,
  Text,
  TextInput,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import {
  IconArchiveFilled,
  IconMailFilled,
  IconMailOpenedFilled,
  IconTrashFilled,
} from "@tabler/icons-react";
import {
  IconArchiveOff,
  IconArrowsDiagonal,
  IconArrowsDiagonalMinimize,
  IconRefresh,
  IconAdjustmentsHorizontalFilled,
  IconRss,
  IconSearchFilled,
} from "@/components/icons/solid";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import { Virtuoso, type VirtuosoHandle } from "react-virtuoso";
import {
  listAllFeedItemsOptions,
  listAllFeedItemsQueryKey,
  listFeedsQueryKey,
} from "@/client/@tanstack/react-query.gen";
import { batchFeedItems } from "@/client/sdk.gen";
import type {
  FeedItemBatchAction,
  FeedItemBatchResponse,
  FeedItemListResponse,
  FeedItemReadState,
  FeedItemResponse,
  FeedItemState,
  FeedResponse,
} from "@/client/types.gen";
import { ListPagination } from "@/components/common/list-pagination";
import { PageSizeSelect } from "@/components/common/page-size-select";
import { FilterChip } from "@/components/common/filter-chip";
import { SelectionBar } from "@/components/common/selection-bar";
import { useIdSelection } from "@/hooks/use-id-selection";
import { useNarrowViewport } from "@/hooks/use-narrow-viewport";
import { useResettingState } from "@/hooks/use-resetting-state";
import { extractErrorMessage } from "@/lib/api-error";
import { confirm } from "@/lib/confirm";
import { FEED_ITEM_READ_STATES, FEED_ITEM_STATES } from "@/lib/exhaustive-maps";
import { type DedupedFeedItem, dedupeFeedItems, dedupedItemIds } from "@/lib/feeds/dedupe";
import { UNGROUPED_GROUP } from "@/lib/feeds/groups";
import { feedNavDelta, nextFeedItemIndex, shouldIgnoreFeedNavHotkey } from "@/lib/feeds/keyboard";
import { formatRelativeTime } from "@/lib/format-relative-time";
import { useUIStore } from "@/stores/ui";
import { FeedArticle } from "./feed-article";
import classes from "./feed-reader.module.css";

function isFeedItemState(value: string): value is FeedItemState {
  return value === "active" || value === "ignored" || value === "all";
}

function isFeedItemReadState(value: string): value is FeedItemReadState {
  return value === "unread" || value === "read" || value === "all";
}

function emptyBatch(): FeedItemBatchResponse {
  return { affected: 0, missing: 0, skipped: 0, submitted: 0, task_ids: [] };
}

/** 条目 id 到条目. 跨来源多选时选中项可能已不在当前列表, 因此取自查询缓存而非当前页. */
type FeedItemIndex = ReadonlyMap<number, FeedItemResponse>;

async function batchAcrossFeeds(
  index: FeedItemIndex,
  ids: readonly number[],
  action: FeedItemBatchAction,
): Promise<FeedItemBatchResponse> {
  const grouped = new Map<number, number[]>();
  const totals = emptyBatch();
  for (const id of ids) {
    const item = index.get(id);
    if (item == null) {
      totals.missing += 1;
      continue;
    }
    const list = grouped.get(item.feed_id);
    if (list == null) {
      grouped.set(item.feed_id, [id]);
    } else {
      list.push(id);
    }
  }
  for (const [feedId, feedIds] of grouped) {
    const { data } = await batchFeedItems({
      path: { feed_id: feedId },
      body: { action, ids: feedIds },
      throwOnError: true,
    });
    totals.affected += data.affected;
    totals.missing += data.missing;
    totals.skipped = (totals.skipped ?? 0) + (data.skipped ?? 0);
    totals.submitted = (totals.submitted ?? 0) + (data.submitted ?? 0);
    totals.task_ids = [...(totals.task_ids ?? []), ...(data.task_ids ?? [])];
  }
  return totals;
}

function FeedReaderRow({
  row,
  feed,
  expanded,
  selected,
  showFeedName,
  busy,
  onToggleExpand,
  onToggleSelect,
  onScrape,
  onIgnore,
  onUnignore,
  onMarkRead,
  onMarkUnread,
  onDelete,
  onOpenFeed,
}: {
  row: DedupedFeedItem;
  feed: FeedResponse | undefined;
  expanded: boolean;
  selected: boolean;
  showFeedName: boolean;
  busy: boolean;
  onToggleExpand: () => void;
  onToggleSelect: (id: number) => void;
  onScrape: (id: number) => void;
  onIgnore: (id: number) => void;
  onUnignore: (id: number) => void;
  onMarkRead: () => void;
  onMarkUnread: () => void;
  onDelete: (id: number) => void;
  onOpenFeed: (feed: FeedResponse) => void;
}) {
  return (
    <FeedArticle
      item={row.item}
      feed={feed}
      expanded={expanded}
      selected={selected}
      duplicateCount={row.duplicates.length}
      showFeedName={showFeedName}
      busy={busy}
      onToggleExpand={onToggleExpand}
      onToggleSelect={() => onToggleSelect(row.item.id)}
      onScrape={() => onScrape(row.item.id)}
      onIgnore={() => onIgnore(row.item.id)}
      onUnignore={() => onUnignore(row.item.id)}
      onMarkRead={onMarkRead}
      onMarkUnread={onMarkUnread}
      onDelete={() => onDelete(row.item.id)}
      onOpenFeed={onOpenFeed}
    />
  );
}

export function FeedReader({
  feeds,
  feedId,
  group,
  q,
  state,
  read,
  page,
  dedupe,
  sidebar,
  onQueryChange,
  onStateChange,
  onReadChange,
  onPageChange,
  onDedupeChange,
  onOpenFeed,
}: {
  feeds: readonly FeedResponse[];
  feedId: number | undefined;
  group: string | undefined;
  q: string | undefined;
  state: FeedItemState;
  read: FeedItemReadState;
  page: number;
  dedupe: boolean;
  /** 右栏 (订阅源清单与自动规则). 放在工具栏之下, 与列表面板同顶对齐. */
  sidebar?: ReactNode;
  onQueryChange: (q: string | undefined) => void;
  onStateChange: (state: FeedItemState) => void;
  onReadChange: (read: FeedItemReadState) => void;
  onPageChange: (page: number) => void;
  onDedupeChange: (dedupe: boolean) => void;
  onOpenFeed: (feed: FeedResponse) => void;
}) {
  const { t, i18n } = useTranslation(["feeds", "common"]);
  const queryClient = useQueryClient();
  const narrowViewport = useNarrowViewport("md");
  const [filtersOpened, { open: openFilters, close: closeFilters }] = useDisclosure(false);
  const limit = useUIStore((s) => s.pageSizes.feedItems);
  const [searchInput, setSearchInput] = useResettingState(() => q ?? "", q);
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set());
  const [collapsed, setCollapsed] = useState<Set<number>>(() => new Set());
  const [expandAll, setExpandAll] = useState(false);
  const [cursorId, setCursorId] = useState<number | null>(null);
  const [navSeq, setNavSeq] = useState(0);
  const virtuosoRef = useRef<VirtuosoHandle>(null);
  const pendingScrollIndex = useRef<number | null>(null);
  const { selected, selectedIds, toggleOne, toggleAll, isAllSelected, clear } = useIdSelection();

  const feedsById = useMemo(() => new Map(feeds.map((feed) => [feed.id, feed])), [feeds]);

  const itemQuery = useMemo(() => {
    const query: {
      offset: number;
      limit: number;
      state: FeedItemState;
      read: FeedItemReadState;
      search?: string;
      feed_id?: number;
      group?: string;
    } = {
      offset: (page - 1) * limit,
      limit,
      state,
      read,
    };
    if (q != null && q !== "") {
      query.search = q;
    }
    if (feedId != null) {
      query.feed_id = feedId;
    } else if (group === UNGROUPED_GROUP) {
      query.group = "";
    } else if (group != null && group !== "") {
      query.group = group;
    }
    return query;
  }, [feedId, group, limit, page, q, read, state]);

  const { data, isLoading } = useQuery(listAllFeedItemsOptions({ query: itemQuery }));
  const items = data?.items ?? [];
  const total = data?.total ?? 0;

  /**
   * 跨来源多选: 在别的来源勾选的条目切走后已不在当前列表, 提交时仍要能按 id 找回它所属的源.
   * 这些条目此前被浏览过, 都还在查询缓存里; 当前页优先, 同名条目的最新副本以当前页为准.
   */
  function readItemIndex(): FeedItemIndex {
    const index = new Map<number, FeedItemResponse>();
    for (const [, cached] of queryClient.getQueriesData<FeedItemListResponse>({
      queryKey: listAllFeedItemsQueryKey(),
    })) {
      for (const item of cached?.items ?? []) {
        index.set(item.id, item);
      }
    }
    for (const item of items) {
      index.set(item.id, item);
    }
    return index;
  }

  const totalPages = Math.max(1, Math.ceil(total / limit));

  const rows = useMemo(
    () =>
      dedupe
        ? dedupeFeedItems(data?.items ?? [])
        : (data?.items ?? []).map((item) => ({ item, duplicates: [] })),
    [dedupe, data?.items],
  );
  /** 代表行 id 展开为该行折叠的全部条目; 非代表 id 原样保留. */
  const readIds = useCallback(
    (ids: readonly number[]): number[] => {
      const byId = new Map(rows.map((row) => [row.item.id, row]));
      return ids.flatMap((id) => {
        const row = byId.get(id);
        return row == null ? [id] : dedupedItemIds(row);
      });
    },
    [rows],
  );
  const indexByItemId = useMemo(() => {
    const map = new Map<number, number>();
    rows.forEach((row, index) => map.set(row.item.id, index));
    return map;
  }, [rows]);
  const visibleIds = rows.map((row) => row.item.id);
  const allSelected = isAllSelected(visibleIds);

  /** 最近刷新时间与异常源数量: 标题行右侧的状态文案, 只用已拉取过的源. */
  const lastFetchedAt = useMemo(() => {
    let latest: { iso: string; stamp: number } | null = null;
    for (const feed of feeds) {
      if (feed.last_fetched_at == null) {
        continue;
      }
      const stamp = Date.parse(feed.last_fetched_at);
      if (!Number.isNaN(stamp) && (latest == null || stamp > latest.stamp)) {
        latest = { iso: feed.last_fetched_at, stamp };
      }
    }
    return latest?.iso ?? null;
  }, [feeds]);
  const failingFeeds = feeds.filter((feed) => (feed.last_error ?? "") !== "").length;

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: listAllFeedItemsQueryKey() });
    void queryClient.invalidateQueries({ queryKey: listFeedsQueryKey() });
  }

  const patchReadAt = useCallback(
    (ids: readonly number[], nextRead: boolean) => {
      const idSet = new Set(ids);
      const stamp = new Date().toISOString();
      queryClient.setQueryData<FeedItemListResponse>(
        listAllFeedItemsQueryKey({ query: itemQuery }),
        (current) => {
          if (current == null) {
            return current;
          }
          return {
            ...current,
            items: current.items.map((item) => {
              if (!idSet.has(item.id)) {
                return item;
              }
              if (nextRead) {
                return item.read_at != null ? item : { ...item, read_at: stamp };
              }
              return { ...item, read_at: null };
            }),
          };
        },
      );
    },
    [itemQuery, queryClient],
  );

  const batchMutation = useMutation({
    mutationFn: ({
      action,
      ids,
    }: {
      action: Exclude<FeedItemBatchAction, "scrape" | "read" | "unread">;
      ids: number[];
    }) => batchAcrossFeeds(readItemIndex(), ids, action),
    onSuccess: (result) => {
      const message =
        result.missing > 0
          ? t("batchActionResultWithMissing", {
              affected: result.affected,
              missing: result.missing,
            })
          : t("batchActionResult", { affected: result.affected });
      notifications.show({ message, color: "blue" });
      clear();
      invalidate();
    },
    onError: (error) =>
      notifications.show({
        message: extractErrorMessage(error, t("common:toast.operationFailed")),
        color: "red",
      }),
  });
  const readMutation = useMutation({
    mutationFn: ({ action, ids }: { action: "read" | "unread"; ids: number[]; notify?: boolean }) =>
      batchAcrossFeeds(readItemIndex(), ids, action),
    onSuccess: (result, vars) => {
      patchReadAt(vars.ids, vars.action === "read");
      void queryClient.invalidateQueries({ queryKey: listFeedsQueryKey() });
      if (vars.notify === false) {
        return;
      }
      const message =
        result.missing > 0
          ? t("batchActionResultWithMissing", {
              affected: result.affected,
              missing: result.missing,
            })
          : t("batchActionResult", { affected: result.affected });
      notifications.show({ message, color: "blue" });
      clear();
    },
    onError: (error) => {
      invalidate();
      notifications.show({
        message: extractErrorMessage(error, t("common:toast.operationFailed")),
        color: "red",
      });
    },
  });
  /** 已读状态按折叠组整体写入: 代表行与它的重复条目共进退. */
  const setRead = useCallback(
    (action: "read" | "unread", ids: readonly number[], notify?: boolean) => {
      readMutation.mutate({ action, ids: readIds(ids), notify });
    },
    [readIds, readMutation],
  );
  const scrapeMutation = useMutation({
    mutationFn: (ids: number[]) => batchAcrossFeeds(readItemIndex(), ids, "scrape"),
    onSuccess: (result) => {
      notifications.show({
        message: t("scrapeBatchResult", {
          submitted: result.submitted,
          skipped: result.skipped,
          missing: result.missing,
        }),
        color: "blue",
      });
      clear();
      invalidate();
    },
    onError: (error) =>
      notifications.show({
        message: extractErrorMessage(error, t("common:toast.operationFailed")),
        color: "red",
      }),
  });

  const busy = scrapeMutation.isPending || batchMutation.isPending || readMutation.isPending;
  const showIgnore = state !== "ignored";
  const showUnignore = state !== "active";
  const showMarkRead = read !== "read";
  const showMarkUnread = read !== "unread";

  function applySearch() {
    clear();
    onQueryChange(searchInput.trim() || undefined);
  }

  function changeState(next: string) {
    if (!isFeedItemState(next)) {
      return;
    }
    clear();
    onStateChange(next);
  }

  function changeRead(next: string) {
    if (!isFeedItemReadState(next)) {
      return;
    }
    clear();
    onReadChange(next);
  }

  const deleteIds = useCallback(
    async (ids: number[]) => {
      if (ids.length === 0) {
        return;
      }
      const ok = await confirm({
        title: ids.length === 1 ? t("confirm.deleteItemTitle") : t("confirm.deleteItemsTitle"),
        message:
          ids.length === 1
            ? t("confirm.deleteItemMessage")
            : t("confirm.deleteItemsMessage", { count: ids.length }),
        confirmLabel: t("common:actions.delete"),
      });
      if (ok) {
        batchMutation.mutate({ action: "delete", ids });
      }
    },
    [batchMutation, t],
  );

  const toggleExpand = useCallback(
    (id: number) => {
      setCursorId(id);
      if (expandAll) {
        setCollapsed((prev) => {
          const next = new Set(prev);
          if (next.has(id)) {
            next.delete(id);
          } else {
            next.add(id);
          }
          return next;
        });
        return;
      }
      setExpanded((prev) => {
        const next = new Set(prev);
        if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        return next;
      });
    },
    [expandAll],
  );

  const markReadOnExpand = useCallback(
    (id: number, unread: boolean) => {
      const isExpanded = expandAll ? !collapsed.has(id) : expanded.has(id);
      if (!isExpanded && unread) {
        setRead("read", [id], false);
      }
      toggleExpand(id);
    },
    [collapsed, expandAll, expanded, setRead, toggleExpand],
  );

  const currentItemIndex = useCallback((): number => {
    if (cursorId != null) {
      const indexed = rows.findIndex((row) => row.item.id === cursorId);
      if (indexed >= 0) {
        return indexed;
      }
    }
    for (let index = 0; index < rows.length; index += 1) {
      const id = rows[index]?.item.id;
      if (id == null) {
        continue;
      }
      const isOpen = expandAll ? !collapsed.has(id) : expanded.has(id);
      if (isOpen) {
        return index;
      }
    }
    return -1;
  }, [collapsed, cursorId, expandAll, expanded, rows]);

  const openItemAt = useCallback(
    (index: number) => {
      const row = rows[index];
      if (row == null) {
        return;
      }
      const id = row.item.id;
      pendingScrollIndex.current = indexByItemId.get(id) ?? null;
      setCursorId(id);
      setNavSeq((seq) => seq + 1);
      setExpandAll(false);
      setCollapsed(new Set());
      setExpanded(new Set([id]));
      if (row.item.read_at == null) {
        setRead("read", [id], false);
      }
    },
    [indexByItemId, rows, setRead],
  );

  const moveExpanded = useCallback(
    (delta: number) => {
      const next = nextFeedItemIndex(currentItemIndex(), delta, rows.length);
      if (next == null) {
        return;
      }
      openItemAt(next);
    },
    [currentItemIndex, openItemAt, rows.length],
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) {
        return;
      }
      const delta = feedNavDelta(event.key);
      if (delta == null || shouldIgnoreFeedNavHotkey(event.target)) {
        return;
      }
      event.preventDefault();
      moveExpanded(delta);
    }
    document.documentElement.addEventListener("keydown", onKeyDown);
    return () => document.documentElement.removeEventListener("keydown", onKeyDown);
  }, [moveExpanded]);

  // 在绘制前滚动: 收起的旧条目与新条目的滚动落在同一帧, 不会先画出中间态.
  useLayoutEffect(() => {
    if (navSeq === 0) {
      return;
    }
    const index = pendingScrollIndex.current;
    if (index == null) {
      return;
    }
    pendingScrollIndex.current = null;
    // scrollIntoView 在条目已可见时不滚动, 键盘导航必须无条件顶到最上方.
    virtuosoRef.current?.scrollToIndex({ index, align: "start", behavior: "auto" });
  }, [navSeq]);

  const renderRow = useCallback(
    (_index: number, row: DedupedFeedItem) => {
      return (
        <FeedReaderRow
          row={row}
          feed={feedsById.get(row.item.feed_id)}
          expanded={expandAll ? !collapsed.has(row.item.id) : expanded.has(row.item.id)}
          selected={selected.has(row.item.id)}
          showFeedName={feedId == null}
          busy={busy}
          onToggleExpand={() => markReadOnExpand(row.item.id, row.item.read_at == null)}
          onToggleSelect={toggleOne}
          onScrape={(id) => scrapeMutation.mutate([id])}
          onIgnore={(id) => batchMutation.mutate({ action: "ignore", ids: [id] })}
          onUnignore={(id) => batchMutation.mutate({ action: "unignore", ids: [id] })}
          onMarkRead={() => setRead("read", [row.item.id])}
          onMarkUnread={() => setRead("unread", [row.item.id])}
          onDelete={(id) => void deleteIds([id])}
          onOpenFeed={onOpenFeed}
        />
      );
    },
    [
      batchMutation,
      busy,
      collapsed,
      deleteIds,
      expandAll,
      expanded,
      feedId,
      feedsById,
      markReadOnExpand,
      onOpenFeed,
      scrapeMutation,
      selected,
      setRead,
      toggleOne,
    ],
  );

  // 筛选控件只在窄屏的面板与宽屏的标题行之间渲染一处: 两处都渲染会让同一个输入框在 DOM 里存在两个.
  // 状态与已读是两个正交维度, 各自成组, 中间用分隔线断开 —— 两组都有「全部」, 不断开分不清归属.
  const filterChips = (
    <div className={classes.chipRow}>
      {FEED_ITEM_STATES.map((value) => (
        <FilterChip
          key={value}
          label={t(`historyStates.${value}`)}
          active={state === value}
          onClick={() => changeState(value)}
        />
      ))}
      <span className={classes.chipDivider} aria-hidden />
      {FEED_ITEM_READ_STATES.map((value) => (
        <FilterChip
          key={value}
          label={t(`historyReadStates.${value}`)}
          active={read === value}
          onClick={() => changeRead(value)}
        />
      ))}
    </div>
  );

  const searchControls = (
    <div className={classes.toolbarSearch}>
      <TextInput
        value={searchInput}
        onChange={(event) => setSearchInput(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            applySearch();
          }
        }}
        onBlur={applySearch}
        placeholder={t("historySearchPlaceholder")}
        leftSection={<IconSearchFilled size={16} />}
        w={{ base: "100%", sm: 220 }}
      />
      <Switch
        size="sm"
        checked={dedupe}
        onChange={(event) => onDedupeChange(event.currentTarget.checked)}
        label={t("reader.dedupe")}
      />
    </div>
  );

  const expandButton = (
    <Button
      size="xs"
      variant="light"
      leftSection={
        expandAll ? <IconArrowsDiagonalMinimize size={14} /> : <IconArrowsDiagonal size={14} />
      }
      onClick={() => {
        setExpandAll((prev) => !prev);
        setExpanded(new Set());
        setCollapsed(new Set());
      }}
    >
      {expandAll ? t("reader.collapseAll") : t("reader.expandAll")}
    </Button>
  );

  const pageSizeSelect = (
    <PageSizeSelect
      sizeKey="feedItems"
      onChanged={() => {
        clear();
        onPageChange(1);
      }}
    />
  );

  /** 表头首格的全选框: 无标签, 列宽只有 24px. */
  const headerCheckbox = (
    <Checkbox
      checked={allSelected}
      indeterminate={selectedIds.length > 0 && !allSelected}
      disabled={visibleIds.length === 0 || busy}
      onChange={() => toggleAll(visibleIds)}
      aria-label={t("reader.selectPage")}
    />
  );

  const refreshStatus = (
    <span className={classes.refreshStatus}>
      {t("reader.itemCount", { count: total })}
      {" · "}
      {lastFetchedAt == null
        ? t("reader.neverFetched")
        : t("reader.lastRefresh", {
            time: formatRelativeTime(lastFetchedAt, i18n.language, t("reader.justNow")),
          })}
      {" · "}
      <span data-tone={failingFeeds === 0 ? "ok" : "warn"}>
        {failingFeeds === 0 ? t("reader.healthy") : t("reader.degraded", { count: failingFeeds })}
      </span>
    </span>
  );

  return (
    <Stack gap="sm" style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
      {narrowViewport ? (
        // 窄屏: 搜索常驻一行 —— 它是订阅的主入口, 收进底部面板后每次搜索都要多点一步;
        // 筛选芯片与每页条数进底部面板, 与它们的开关同处一地.
        <Stack gap="xs" style={{ minWidth: 0 }}>
          <Group gap="xs" wrap="nowrap" align="center" style={{ minWidth: 0 }}>
            <div className={classes.toolbarSearch} style={{ flex: 1, minWidth: 0 }}>
              <TextInput
                value={searchInput}
                onChange={(event) => setSearchInput(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    applySearch();
                  }
                }}
                onBlur={applySearch}
                placeholder={t("historySearchPlaceholder")}
                leftSection={<IconSearchFilled size={16} />}
                w="100%"
              />
            </div>
            <ActionIcon
              variant="light"
              size="lg"
              aria-label={t("common:actions.filters")}
              onClick={openFilters}
            >
              <IconAdjustmentsHorizontalFilled size={18} />
            </ActionIcon>
          </Group>
          <Group gap="xs" wrap="nowrap" align="center" style={{ minWidth: 0 }}>
            <Text size="sm" c="dimmed" truncate style={{ flex: 1, minWidth: 0 }}>
              {t("reader.itemCount", { count: total })}
            </Text>
          </Group>
        </Stack>
      ) : (
        <>
          <div className={classes.toolbar}>
            <div className={classes.toolbarFilters}>{filterChips}</div>
            <span className={classes.grow} />
            {refreshStatus}
          </div>
          <div className={classes.toolbar}>
            {searchControls}
            <span className={classes.grow} />
            {expandButton}
            {pageSizeSelect}
          </div>
        </>
      )}

      <SelectionBar count={selectedIds.length} onClear={clear}>
        {showMarkRead && (
          <Button
            size="xs"
            variant="light"
            leftSection={<IconMailOpenedFilled size={14} />}
            loading={readMutation.isPending}
            disabled={selectedIds.length === 0 || busy}
            onClick={() => setRead("read", selectedIds)}
          >
            {t("actions.markRead")}
          </Button>
        )}
        {showMarkUnread && (
          <Button
            size="xs"
            variant="light"
            leftSection={<IconMailFilled size={14} />}
            loading={readMutation.isPending}
            disabled={selectedIds.length === 0 || busy}
            onClick={() => setRead("unread", selectedIds)}
          >
            {t("actions.markUnread")}
          </Button>
        )}
        {showIgnore && (
          <Button
            size="xs"
            variant="light"
            leftSection={<IconArchiveFilled size={14} />}
            loading={batchMutation.isPending}
            disabled={selectedIds.length === 0 || busy}
            onClick={() => batchMutation.mutate({ action: "ignore", ids: selectedIds })}
          >
            {t("actions.ignore")}
          </Button>
        )}
        {showUnignore && (
          <Button
            size="xs"
            variant="light"
            leftSection={<IconArchiveOff size={14} />}
            loading={batchMutation.isPending}
            disabled={selectedIds.length === 0 || busy}
            onClick={() => batchMutation.mutate({ action: "unignore", ids: selectedIds })}
          >
            {t("actions.unignore")}
          </Button>
        )}
        <Button
          size="xs"
          variant="light"
          color="red"
          leftSection={<IconTrashFilled size={14} />}
          loading={batchMutation.isPending}
          disabled={selectedIds.length === 0 || busy}
          onClick={() => void deleteIds(selectedIds)}
        >
          {t("common:actions.delete")}
        </Button>
        <Button
          size="xs"
          variant="light"
          leftSection={<IconRefresh size={14} />}
          loading={scrapeMutation.isPending}
          disabled={selectedIds.length === 0 || busy}
          onClick={() => scrapeMutation.mutate(selectedIds)}
        >
          {t("actions.scrape")}
        </Button>
      </SelectionBar>

      <Drawer
        opened={filtersOpened && narrowViewport}
        onClose={closeFilters}
        position="bottom"
        size="65%"
        title={t("common:actions.filters")}
      >
        <Stack gap="md" style={{ minWidth: 0 }}>
          <Group gap="xs" wrap="wrap">
            {filterChips}
          </Group>
          <Group gap="xs" wrap="wrap">
            {expandButton}
            {pageSizeSelect}
          </Group>
        </Stack>
      </Drawer>

      {/* 列表下界: 窄屏筛选行与批量条折行后, 缺下界时列表会被压成 0 高. */}
      <div className={classes.split}>
        <div className={classes.listColumn}>
          <div className={classes.panel}>
            <div className={classes.listHead}>
              {headerCheckbox}
              <span />
              <span>{t("reader.columns.item")}</span>
              <span className={classes.date}>{t("reader.columns.date")}</span>
              <span className={classes.source}>{t("reader.columns.source")}</span>
              <span>{t("reader.columns.status")}</span>
              <span className={classes.end} />
            </div>
            <div style={{ flex: 1, minHeight: 0 }}>
              {!isLoading && rows.length === 0 ? (
                <div className={classes.empty}>
                  <span className={classes.emptyIcon}>
                    <IconRss size={18} />
                  </span>
                  <span className={classes.emptyTitle}>{t("historyEmpty")}</span>
                  <span className={classes.emptyHint}>{t("emptyHint")}</span>
                </div>
              ) : (
                <Virtuoso
                  ref={virtuosoRef}
                  key={`${itemQuery.offset}:${itemQuery.state}:${itemQuery.read}:${itemQuery.search ?? ""}:${itemQuery.feed_id ?? ""}:${itemQuery.group ?? ""}`}
                  style={{ height: "100%" }}
                  data={rows}
                  computeItemKey={(_index, row) => row.item.id}
                  // 上下各预渲染一段: 向上滚动时条目已挂载测量过, 不会先按旧高度定位再被撑开.
                  increaseViewportBy={400}
                  itemContent={renderRow}
                />
              )}
            </div>
          </div>

          <Group justify="center">
            <ListPagination
              totalPages={totalPages}
              page={page}
              onChange={(next) => {
                clear();
                onPageChange(next);
              }}
            />
          </Group>
        </div>

        {sidebar != null && (
          <Box visibleFrom="md" className={classes.sidebar}>
            {sidebar}
          </Box>
        )}
      </div>
    </Stack>
  );
}
