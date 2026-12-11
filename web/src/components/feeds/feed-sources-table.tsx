import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Checkbox,
  Group,
  Menu,
  Modal,
  Skeleton,
  Stack,
  Switch,
  Table,
  Text,
  Textarea,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconCopyFilled, IconTrashFilled } from "@tabler/icons-react";
import {
  IconClockPlay,
  IconDotsFilled,
  IconFilterFilled,
  IconPencilFilled,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
} from "@/components/icons/solid";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { listAllFeedItemsQueryKey, listFeedsQueryKey } from "@/client/@tanstack/react-query.gen";
import { deleteFeed, pollFeed, updateFeed } from "@/client/sdk.gen";
import type { FeedResponse, SortOrder } from "@/client/types.gen";
import { ListToolbar } from "@/components/common/list-toolbar";
import { SelectionBar } from "@/components/common/selection-bar";
import { SortableTh } from "@/components/common/sortable-th";
import { intervalLabelCount, intervalLabelKey } from "@/components/feeds/feed-form";
import { useIdSelection } from "@/hooks/use-id-selection";
import { extractErrorMessage } from "@/lib/api-error";
import { confirm } from "@/lib/confirm";
import { feedDisplayName, feedGroup, type FeedSourceSortField } from "@/lib/feeds/groups";
import { parseIgnoreKeywordsText } from "@/lib/feeds/keywords";
import { useUIStore } from "@/stores/ui";
import classes from "./feed-sources-table.module.css";

const CELL_OVERFLOW = { overflow: "hidden", maxWidth: 0 } as const;

function feedHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** 上次抓取: 当天与昨天只给时分, 更早给月日; 跨年补年份. */
function formatFetchTime(
  value: string | null | undefined,
  today: string,
  yesterday: string,
): string | null {
  if (value == null) {
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  const now = new Date();
  const clock = date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  if (date.toDateString() === now.toDateString()) {
    return `${today} ${clock}`;
  }
  const previous = new Date(now);
  previous.setDate(now.getDate() - 1);
  if (date.toDateString() === previous.toDateString()) {
    return `${yesterday} ${clock}`;
  }
  if (date.getFullYear() === now.getFullYear()) {
    return `${date.toLocaleDateString([], { month: "2-digit", day: "2-digit" })} ${clock}`;
  }
  return date.toLocaleDateString();
}

type BatchKind = "poll" | "enable" | "disable" | "enqueue" | "discover" | "keywords" | "delete";

function unionIgnoreKeywords(current: readonly string[], extra: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of [...current, ...extra]) {
    const keyword = raw.trim();
    if (keyword === "") {
      continue;
    }
    const key = keyword.toLocaleLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(keyword);
  }
  return result;
}

async function pollOne(id: number) {
  await pollFeed({ path: { feed_id: id }, throwOnError: true });
}

async function runBatch(
  ids: readonly number[],
  each: (id: number) => Promise<void>,
): Promise<{ ok: number; failed: number }> {
  let ok = 0;
  let failed = 0;
  for (const id of ids) {
    try {
      await each(id);
      ok += 1;
    } catch {
      failed += 1;
    }
  }
  return { ok, failed };
}

export interface FeedSourcesTableProps {
  items: FeedResponse[];
  isLoading: boolean;
  total: number;
  page: number;
  sortBy: FeedSourceSortField;
  order: SortOrder;
  /** 可见集合的标识; 变化时清空多选. 见 useIdSelection. */
  selectionScope: string;
  onPageChange: (page: number) => void;
  onSort: (field: FeedSourceSortField) => void;
  onEdit: (feed: FeedResponse) => void;
  onCopyConfig: (feed: FeedResponse) => void;
  highlightId?: number;
  /** 表体下方的补充内容, 与表格同处滚动区域. */
  footer?: ReactNode;
}

export function FeedSourcesTable({
  items,
  isLoading,
  total,
  page,
  sortBy,
  order,
  selectionScope,
  onPageChange,
  onSort,
  onEdit,
  onCopyConfig,
  highlightId,
  footer,
}: FeedSourcesTableProps) {
  const { t } = useTranslation(["feeds", "common"]);
  const queryClient = useQueryClient();
  const limit = useUIStore((s) => s.pageSizes.feedSources);
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const pageIds = items.map((feed) => feed.id);
  const { selected, selectedIds, toggleOne, toggleAll, isAllSelected, clear } = useIdSelection(
    `${selectionScope}:${limit}`,
  );
  const allSelected = isAllSelected(pageIds);
  const [batchKind, setBatchKind] = useState<BatchKind | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [keywordOpen, setKeywordOpen] = useState(false);
  const [keywordDraft, setKeywordDraft] = useState("");
  const [keywordReplace, setKeywordReplace] = useState(false);
  const busy = batchKind != null || togglingId != null;

  useEffect(() => {
    if (highlightId == null) {
      return;
    }
    if (!items.some((feed) => feed.id === highlightId)) {
      return;
    }
    const rowId = `feed-source-${highlightId}`;
    const timer = window.setTimeout(() => {
      document.getElementById(rowId)?.scrollIntoView({ block: "nearest" });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [highlightId, items]);

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: listFeedsQueryKey() });
    void queryClient.invalidateQueries({ queryKey: listAllFeedItemsQueryKey() });
  }

  function showBatchResult(result: { ok: number; failed: number }) {
    notifications.show({
      message:
        result.failed > 0
          ? t("batchSourceResultWithFailed", result)
          : t("batchSourceResult", result),
      color: result.failed > 0 ? "red" : "blue",
    });
  }

  function handlePageChange(next: number) {
    clear();
    onPageChange(next);
  }

  async function handlePoll(ids: readonly number[]) {
    if (ids.length === 0) {
      return;
    }
    setBatchKind("poll");
    try {
      showBatchResult(await runBatch(ids, pollOne));
      invalidate();
    } finally {
      setBatchKind(null);
    }
  }

  async function handlePatchSelected(
    ids: readonly number[],
    kind: Exclude<BatchKind, "poll" | "delete" | "keywords">,
    body: { enabled: boolean } | { auto_enqueue: boolean },
  ) {
    if (ids.length === 0) {
      return;
    }
    setBatchKind(kind);
    try {
      showBatchResult(
        await runBatch(ids, async (id) => {
          await updateFeed({ path: { feed_id: id }, body, throwOnError: true });
        }),
      );
      clear();
      invalidate();
    } finally {
      setBatchKind(null);
    }
  }

  async function handleIgnoreKeywords() {
    const ids = selectedIds;
    if (ids.length === 0) {
      return;
    }
    const extra = parseIgnoreKeywordsText(keywordDraft);
    setBatchKind("keywords");
    try {
      showBatchResult(
        await runBatch(ids, async (id) => {
          const feed = items.find((row) => row.id === id);
          const current = feed?.ignore_keywords ?? [];
          const ignore_keywords = keywordReplace ? extra : unionIgnoreKeywords(current, extra);
          await updateFeed({
            path: { feed_id: id },
            body: { ignore_keywords },
            throwOnError: true,
          });
        }),
      );
      setKeywordOpen(false);
      clear();
      invalidate();
    } finally {
      setBatchKind(null);
    }
  }

  async function handleDelete(ids: readonly number[]) {
    if (ids.length === 0) {
      return;
    }
    const named = ids.length === 1 ? items.find((feed) => feed.id === ids[0]) : undefined;
    const ok = await confirm({
      title: ids.length === 1 ? t("confirm.deleteTitle") : t("confirm.deleteManyTitle"),
      message:
        named != null
          ? t("confirm.deleteMessage", { name: feedDisplayName(named) })
          : t("confirm.deleteManyMessage", { count: ids.length }),
      confirmLabel: t("common:actions.delete"),
    });
    if (!ok) {
      return;
    }
    setBatchKind("delete");
    try {
      showBatchResult(
        await runBatch(ids, async (id) => {
          await deleteFeed({ path: { feed_id: id }, throwOnError: true });
        }),
      );
      clear();
      invalidate();
    } finally {
      setBatchKind(null);
    }
  }

  async function handleToggleEnabled(feed: FeedResponse) {
    setTogglingId(feed.id);
    try {
      await updateFeed({
        path: { feed_id: feed.id },
        body: { enabled: !feed.enabled },
        throwOnError: true,
      });
      invalidate();
    } catch (err) {
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      });
    } finally {
      setTogglingId(null);
    }
  }

  async function handleToggleAutoEnqueue(feed: FeedResponse) {
    setTogglingId(feed.id);
    try {
      await updateFeed({
        path: { feed_id: feed.id },
        body: { auto_enqueue: !feed.auto_enqueue },
        throwOnError: true,
      });
      invalidate();
    } catch (err) {
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      });
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <>
      <Modal
        opened={keywordOpen}
        onClose={() => setKeywordOpen(false)}
        title={t("keywordDialog.title")}
        centered
      >
        <Stack gap="md">
          <Textarea
            label={t("fields.ignoreKeywords")}
            description={t("fields.ignoreKeywordsHint")}
            placeholder={t("fields.ignoreKeywordsPlaceholder")}
            value={keywordDraft}
            onChange={(event) => setKeywordDraft(event.currentTarget.value)}
            autosize
            minRows={3}
            maxRows={10}
          />
          <Switch
            label={t("keywordDialog.replace")}
            description={t("keywordDialog.replaceHint")}
            checked={keywordReplace}
            onChange={(event) => setKeywordReplace(event.currentTarget.checked)}
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setKeywordOpen(false)}>
              {t("common:actions.cancel")}
            </Button>
            <Button loading={batchKind === "keywords"} onClick={() => void handleIgnoreKeywords()}>
              {t("keywordDialog.apply")}
            </Button>
          </Group>
        </Stack>
      </Modal>
      <ListToolbar
        totalPages={totalPages}
        page={page}
        onChange={handlePageChange}
        header={
          <SelectionBar count={selectedIds.length} onClear={clear}>
            {/* 窄屏七个批量按钮分成多行, 占用表体高度: sm 以下改由菜单提供, 选中数仍由 Badge 常驻呈现. */}
            <Group gap="xs" wrap="wrap" visibleFrom="sm">
              <Button
                size="xs"
                variant="light"
                leftSection={<IconClockPlay size={14} />}
                loading={batchKind === "poll"}
                disabled={selectedIds.length === 0 || busy}
                onClick={() => void handlePoll(selectedIds)}
              >
                {t("actions.pollSelected")}
              </Button>
              <Button
                size="xs"
                variant="light"
                loading={batchKind === "enable"}
                disabled={selectedIds.length === 0 || busy}
                onClick={() => void handlePatchSelected(selectedIds, "enable", { enabled: true })}
              >
                {t("actions.enableSelected")}
              </Button>
              <Button
                size="xs"
                variant="light"
                loading={batchKind === "disable"}
                disabled={selectedIds.length === 0 || busy}
                onClick={() => void handlePatchSelected(selectedIds, "disable", { enabled: false })}
              >
                {t("actions.disableSelected")}
              </Button>
              <Button
                size="xs"
                variant="light"
                loading={batchKind === "enqueue"}
                disabled={selectedIds.length === 0 || busy}
                onClick={() =>
                  void handlePatchSelected(selectedIds, "enqueue", { auto_enqueue: true })
                }
              >
                {t("actions.enableAutoEnqueueSelected")}
              </Button>
              <Button
                size="xs"
                variant="light"
                loading={batchKind === "discover"}
                disabled={selectedIds.length === 0 || busy}
                onClick={() =>
                  void handlePatchSelected(selectedIds, "discover", { auto_enqueue: false })
                }
              >
                {t("actions.disableAutoEnqueueSelected")}
              </Button>
              <Button
                size="xs"
                variant="light"
                leftSection={<IconFilterFilled size={14} />}
                loading={batchKind === "keywords"}
                disabled={selectedIds.length === 0 || busy}
                onClick={() => {
                  setKeywordDraft("");
                  setKeywordReplace(false);
                  setKeywordOpen(true);
                }}
              >
                {t("actions.setIgnoreKeywords")}
              </Button>
              <Button
                size="xs"
                variant="light"
                color="red"
                leftSection={<IconTrashFilled size={14} />}
                loading={batchKind === "delete"}
                disabled={selectedIds.length === 0 || busy}
                onClick={() => void handleDelete(selectedIds)}
              >
                {t("common:actions.delete")}
              </Button>
            </Group>
            <Box hiddenFrom="sm">
              <Menu position="bottom-start" withinPortal>
                <Menu.Target>
                  <Button
                    size="xs"
                    variant="light"
                    loading={busy}
                    disabled={selectedIds.length === 0}
                  >
                    {t("columns.actions")}
                  </Button>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Item
                    leftSection={<IconClockPlay size={14} />}
                    disabled={busy}
                    onClick={() => void handlePoll(selectedIds)}
                  >
                    {t("actions.pollSelected")}
                  </Menu.Item>
                  <Menu.Item
                    disabled={busy}
                    onClick={() =>
                      void handlePatchSelected(selectedIds, "enable", { enabled: true })
                    }
                  >
                    {t("actions.enableSelected")}
                  </Menu.Item>
                  <Menu.Item
                    disabled={busy}
                    onClick={() =>
                      void handlePatchSelected(selectedIds, "disable", { enabled: false })
                    }
                  >
                    {t("actions.disableSelected")}
                  </Menu.Item>
                  <Menu.Item
                    disabled={busy}
                    onClick={() =>
                      void handlePatchSelected(selectedIds, "enqueue", { auto_enqueue: true })
                    }
                  >
                    {t("actions.enableAutoEnqueueSelected")}
                  </Menu.Item>
                  <Menu.Item
                    disabled={busy}
                    onClick={() =>
                      void handlePatchSelected(selectedIds, "discover", { auto_enqueue: false })
                    }
                  >
                    {t("actions.disableAutoEnqueueSelected")}
                  </Menu.Item>
                  <Menu.Item
                    leftSection={<IconFilterFilled size={14} />}
                    disabled={busy}
                    onClick={() => {
                      setKeywordDraft("");
                      setKeywordReplace(false);
                      setKeywordOpen(true);
                    }}
                  >
                    {t("actions.setIgnoreKeywords")}
                  </Menu.Item>
                  <Menu.Divider />
                  <Menu.Item
                    color="red"
                    leftSection={<IconTrashFilled size={14} />}
                    disabled={busy}
                    onClick={() => void handleDelete(selectedIds)}
                  >
                    {t("common:actions.delete")}
                  </Menu.Item>
                </Menu.Dropdown>
              </Menu>
            </Box>
          </SelectionBar>
        }
      >
        <Box className={classes.panel}>
          <Table
            stickyHeader
            highlightOnHover
            verticalSpacing="xs"
            layout="fixed"
            w="100%"
            className={classes.table}
          >
            <Table.Thead>
              <Table.Tr>
                <Table.Th w={36}>
                  <Checkbox
                    checked={allSelected}
                    disabled={pageIds.length === 0 || busy}
                    onChange={() => toggleAll(pageIds)}
                    aria-label={t("reader.selectPage")}
                  />
                </Table.Th>
                <SortableTh
                  field="name"
                  label={t("columns.name")}
                  sortBy={sortBy}
                  order={order}
                  onSort={onSort}
                />
                <SortableTh
                  field="interval"
                  label={t("columns.frequency")}
                  sortBy={sortBy}
                  order={order}
                  onSort={onSort}
                  w={118}
                />
                <SortableTh
                  field="last_fetch"
                  label={t("labels.lastFetch")}
                  sortBy={sortBy}
                  order={order}
                  onSort={onSort}
                  w={130}
                />
                <Table.Th w={80}>{t("labels.newItems")}</Table.Th>
                <SortableTh
                  field="auto_enqueue"
                  label={t("columns.autoEnqueue")}
                  sortBy={sortBy}
                  order={order}
                  onSort={onSort}
                  w={112}
                />
                <Table.Th w={52} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {items.map((feed) => {
                const group = feedGroup(feed);
                return (
                  <Table.Tr
                    id={`feed-source-${feed.id}`}
                    key={feed.id}
                    bg={
                      highlightId === feed.id
                        ? "var(--mantine-color-brand-light)"
                        : selected.has(feed.id)
                          ? "var(--mantine-color-blue-light)"
                          : undefined
                    }
                  >
                    <Table.Td>
                      <Checkbox
                        checked={selected.has(feed.id)}
                        disabled={busy}
                        onChange={() => toggleOne(feed.id)}
                      />
                    </Table.Td>
                    <Table.Td style={CELL_OVERFLOW}>
                      <div className={classes.nameCell}>
                        <span
                          className={classes.statusDot}
                          data-enabled={feed.enabled ? "true" : "false"}
                          aria-hidden
                        />
                        <div className={classes.nameBlock}>
                          <Group gap={6} wrap="nowrap">
                            <Link
                              to="/feeds"
                              search={{ feed: feed.id }}
                              className={classes.name}
                              title={feedDisplayName(feed)}
                            >
                              {feedDisplayName(feed)}
                            </Link>
                            {feed.content_type != null && (
                              <Badge size="xs" variant="light">
                                {t(`contentTypes.${feed.content_type}`)}
                              </Badge>
                            )}
                            {!feed.enabled && (
                              <Badge size="xs" variant="light" color="gray">
                                {t("filter.disabled")}
                              </Badge>
                            )}
                          </Group>
                          <span className={classes.host} title={feed.url}>
                            {feedHost(feed.url)}
                            {group !== "" && ` · ${group}`}
                          </span>
                        </div>
                      </div>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm" c="dimmed">
                        {t(intervalLabelKey(feed.interval_seconds), {
                          count: intervalLabelCount(feed.interval_seconds),
                        })}
                      </Text>
                    </Table.Td>
                    <Table.Td style={CELL_OVERFLOW}>
                      <Stack gap={2}>
                        <Text size="sm" c="dimmed" truncate>
                          {formatFetchTime(
                            feed.last_fetched_at,
                            t("labels.today"),
                            t("labels.yesterday"),
                          ) ?? t("labels.never")}
                        </Text>
                        {feed.last_error != null && feed.last_error !== "" && (
                          <span className={classes.error} title={feed.last_error}>
                            {t("labels.fetchFailed")}
                          </span>
                        )}
                      </Stack>
                    </Table.Td>
                    <Table.Td>
                      <span className={classes.unread}>{feed.unread_count ?? 0}</span>
                    </Table.Td>
                    <Table.Td>
                      <Switch
                        checked={feed.auto_enqueue}
                        disabled={busy}
                        onChange={() => void handleToggleAutoEnqueue(feed)}
                        aria-label={t("fields.autoEnqueue")}
                      />
                    </Table.Td>
                    <Table.Td>
                      <Group gap={0} justify="flex-end" wrap="nowrap">
                        <Menu position="bottom-end" withinPortal>
                          <Menu.Target>
                            <ActionIcon
                              size="sm"
                              variant="subtle"
                              aria-label={t("columns.actions")}
                            >
                              <IconDotsFilled size={14} />
                            </ActionIcon>
                          </Menu.Target>
                          <Menu.Dropdown>
                            <Menu.Item
                              leftSection={<IconClockPlay size={14} />}
                              disabled={busy}
                              onClick={() => void handlePoll([feed.id])}
                            >
                              {t("actions.poll")}
                            </Menu.Item>
                            <Menu.Item
                              leftSection={<IconPencilFilled size={14} />}
                              disabled={busy}
                              onClick={() => onEdit(feed)}
                            >
                              {t("common:actions.edit")}
                            </Menu.Item>
                            <Menu.Item
                              leftSection={<IconCopyFilled size={14} />}
                              disabled={busy}
                              onClick={() => onCopyConfig(feed)}
                            >
                              {t("common:actions.copyConfig")}
                            </Menu.Item>
                            <Menu.Item
                              leftSection={
                                feed.enabled ? (
                                  <IconPlayerPauseFilled size={14} />
                                ) : (
                                  <IconPlayerPlayFilled size={14} />
                                )
                              }
                              disabled={busy}
                              onClick={() => void handleToggleEnabled(feed)}
                            >
                              {feed.enabled
                                ? t("actions.disableSelected")
                                : t("actions.enableSelected")}
                            </Menu.Item>
                            <Menu.Divider />
                            <Menu.Item
                              color="red"
                              leftSection={<IconTrashFilled size={14} />}
                              disabled={busy}
                              onClick={() => void handleDelete([feed.id])}
                            >
                              {t("common:actions.delete")}
                            </Menu.Item>
                          </Menu.Dropdown>
                        </Menu>
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
              {isLoading &&
                items.length === 0 &&
                Array.from({ length: 8 }, (_, i) => (
                  <Table.Tr key={`sk-${i}`}>
                    <Table.Td>
                      <Skeleton h={16} w={16} />
                    </Table.Td>
                    <Table.Td>
                      <Skeleton h={14} w="70%" />
                    </Table.Td>
                    <Table.Td>
                      <Skeleton h={14} w={64} />
                    </Table.Td>
                    <Table.Td>
                      <Skeleton h={14} w={120} />
                    </Table.Td>
                    <Table.Td>
                      <Skeleton h={14} w={24} />
                    </Table.Td>
                    <Table.Td>
                      <Skeleton h={18} w={36} />
                    </Table.Td>
                    <Table.Td>
                      <Skeleton h={14} w={18} ml="auto" />
                    </Table.Td>
                  </Table.Tr>
                ))}
            </Table.Tbody>
          </Table>
        </Box>
        {footer}
      </ListToolbar>
    </>
  );
}
