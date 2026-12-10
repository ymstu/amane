import { PageHead } from "@/components/layout/page-head";
import {
  ActionIcon,
  Badge,
  Button,
  Code,
  Collapse,
  Drawer,
  Group,
  Menu,
  Paper,
  ScrollArea,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  UnstyledButton,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconCheckFilled,
  IconChevronDownFilled,
  IconChevronUp,
  IconDotsFilled,
  IconFilterFilled,
  IconListDetailsFilled,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlusFilled,
  IconRefresh,
  IconTrashFilled,
} from "@tabler/icons-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, stripSearchParams } from "@tanstack/react-router";
import { Liquid } from "liquidjs";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import {
  batchTasksMutation,
  getTaskWorkerOptions,
  getTaskWorkerQueryKey,
  listTasksOptions,
  pauseTaskWorkerMutation,
  resumeTaskWorkerMutation,
} from "@/client/@tanstack/react-query.gen";
import { batchSubmitTasks } from "@/client/sdk.gen";
import type { TaskBatchAction, TaskStatus, TaskType } from "@/client/types.gen";
import { HintedActionIcon } from "@/components/common/hinted-action-icon";
import { ListPagination } from "@/components/common/list-pagination";
import { PageSizeSelect } from "@/components/common/page-size-select";
import { APP_SHELL_MAIN_HEIGHT } from "@/components/layout/app-shell-metrics";
import { TaskSubmitModal } from "@/components/task/task-submit-modal";
import { TaskTree } from "@/components/task/task-tree";
import { useNarrowViewport } from "@/hooks/use-narrow-viewport";
import { useResettingState } from "@/hooks/use-resetting-state";
import { extractErrorMessage } from "@/lib/api-error";
import { confirm } from "@/lib/confirm";
import { invalidateTaskQueries } from "@/lib/connection";
import { TASK_STATUSES, TASK_TYPES } from "@/lib/exhaustive-maps";
import { childCountOf } from "@/lib/task/display";
import { useProgressStore } from "@/stores/progress";
import { useUIStore } from "@/stores/ui";
import classes from "./tasks.module.css";

/**
 * LiquidJS 批量刮削模板引擎, 用于将模板渲染为一组番号预览. 语法: https://liquidjs.com/
 * 例: {% for i in (1..50) %}\nMIDV-{{ i | plus: 100 }}\n{% endfor %}
 */
const engine = new Liquid();

/** 与 `POST /tasks/batch/submit` 的 `submissions` 上限一致; 超出后端直接 422. */
const MAX_BATCH_SUBMIT = 1000;

/** 筛选芯片的展示顺序: 活动态在前, 与统计条一致. */
const STATUS_CHIP_ORDER: readonly TaskStatus[] = ["running", "queued", "done", "failed"];

const tasksSearchSchema = z.object({
  status: z.array(z.enum(TASK_STATUSES)).optional(),
  type: z.array(z.enum(TASK_TYPES)).optional(),
  page: z.coerce.number().int().min(1).catch(1).default(1),
});

export const Route = createFileRoute("/tasks")({
  validateSearch: tasksSearchSchema,
  search: { middlewares: [stripSearchParams({ page: 1 })] },
  component: TasksPage,
});

const CANCELABLE_STATUSES: TaskStatus[] = ["queued", "running"];
const FAILED_STATUS: TaskStatus[] = ["failed"];
const DONE_STATUS: TaskStatus[] = ["done"];

type StatusCounts = Record<"all" | TaskStatus, number | undefined>;

function intersectStatuses(
  current: TaskStatus[] | undefined,
  allowed: TaskStatus[],
): TaskStatus[] | null {
  if (current == null || current.length === 0) {
    return allowed;
  }
  const next = current.filter((status) => allowed.includes(status));
  return next.length === 0 ? null : next;
}

function filterBatchBody(
  search: { status?: TaskStatus[]; type?: TaskType[] },
  allowed: TaskStatus[],
): { status: TaskStatus[]; type?: TaskType[] } | null {
  const status = intersectStatuses(search.status, allowed);
  if (status == null) {
    return null;
  }
  return search.type != null && search.type.length > 0 ? { status, type: search.type } : { status };
}

interface StatItem {
  key: string;
  label: string;
  value: number | undefined;
  note: string;
  tone?: "blue" | "green" | "red";
}

/** 统计条: 4 等分卡片, mono 标签 + display 数字 + 说明. 数字全部来自分状态计数. */
function TaskStatStrip({ counts, paused }: { counts: StatusCounts; paused: boolean }) {
  const { t } = useTranslation("tasks");
  const items: StatItem[] = [
    {
      key: "running",
      label: t("stats.running"),
      value: counts.running,
      note: paused ? t("stats.workerPaused") : t("stats.workerRunning"),
      tone: "blue",
    },
    {
      key: "queued",
      label: t("stats.queued"),
      value: counts.queued,
      note: t("stats.queuedNote"),
    },
    {
      key: "done",
      label: t("stats.done"),
      value: counts.done,
      note: t("stats.doneNote"),
      tone: "green",
    },
    {
      key: "failed",
      label: t("stats.failed"),
      value: counts.failed,
      note: t("stats.failedNote"),
      tone: "red",
    },
  ];

  return (
    <div className={classes.statGrid}>
      {items.map((item) => (
        <div key={item.key} className={classes.stat}>
          <div className={classes.statLabel}>{item.label}</div>
          <div className={classes.statValue} data-tone={item.tone}>
            {item.value ?? "—"}
          </div>
          <div className={classes.statNote}>{item.note}</div>
        </div>
      ))}
    </div>
  );
}

/** 状态筛选芯片: 带各状态真实计数; 全部按钮清空状态筛选. */
function StatusFilterChips({
  selected,
  counts,
  onToggle,
  onClear,
}: {
  selected: readonly TaskStatus[];
  counts: StatusCounts;
  onToggle: (status: TaskStatus) => void;
  onClear: () => void;
}) {
  const { t } = useTranslation("tasks");
  return (
    <div className={classes.chips}>
      <UnstyledButton
        type="button"
        className={classes.chip}
        aria-pressed={selected.length === 0}
        onClick={onClear}
      >
        {t("chips.all")}
        <span className={classes.chipCount}>{counts.all ?? "—"}</span>
      </UnstyledButton>
      {STATUS_CHIP_ORDER.map((status) => (
        <UnstyledButton
          key={status}
          type="button"
          className={classes.chip}
          aria-pressed={selected.includes(status)}
          onClick={() => onToggle(status)}
        >
          {t(`chips.${status}`)}
          <span className={classes.chipCount}>{counts[status] ?? "—"}</span>
        </UnstyledButton>
      ))}
    </div>
  );
}

/** 类型筛选按钮: 宽屏为下拉多选, 窄屏在筛选抽屉里仍用芯片. */
function TypeFilterChips({
  selected,
  onToggle,
}: {
  selected: readonly TaskType[];
  onToggle: (type: TaskType) => void;
}) {
  const { t } = useTranslation("tasks");
  return (
    <>
      {TASK_TYPES.map((type) => (
        <Button
          key={type}
          size="compact-sm"
          variant={selected.includes(type) ? "light" : "default"}
          onClick={() => onToggle(type)}
        >
          {t(`filters.${type}`)}
        </Button>
      ))}
    </>
  );
}

function TypeFilterMenu({
  selected,
  onToggle,
  onClear,
}: {
  selected: readonly TaskType[];
  onToggle: (type: TaskType) => void;
  onClear: () => void;
}) {
  const { t } = useTranslation("tasks");
  const only = selected.length === 1 ? selected[0] : undefined;
  const label =
    only != null
      ? t(`filters.${only}`)
      : selected.length === 0
        ? t("filters.allTypes")
        : t("filters.typeCount", { value: selected.length });

  return (
    <Menu shadow="md" width={220} position="bottom-end" closeOnItemClick={false}>
      <Menu.Target>
        <Button
          size="compact-sm"
          variant="default"
          rightSection={<IconChevronDownFilled size={14} />}
          aria-label={t("filters.typeLabel")}
        >
          {label}
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        {selected.length > 0 && (
          <>
            <Menu.Item onClick={onClear}>{t("filters.clearTypes")}</Menu.Item>
            <Menu.Divider />
          </>
        )}
        {TASK_TYPES.map((type) => (
          <Menu.Item
            key={type}
            leftSection={
              selected.includes(type) ? (
                <IconCheckFilled size={14} />
              ) : (
                <span style={{ width: 14 }} aria-hidden />
              )
            }
            onClick={() => onToggle(type)}
          >
            {t(`filters.${type}`)}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}

interface BatchScrapePanelProps {
  template: string;
  onTemplateChange: (value: string) => void;
  preview: readonly string[];
  submitting: boolean;
  onSubmit: () => void;
  /** 宽屏为页内带边框面板; 窄屏置于抽屉内, 外框由抽屉提供. */
  framed: boolean;
}

/** 批量刮削表单: 宽屏在钉高容器内 Collapse 展开, 窄屏置于 Drawer. */
function BatchScrapePanel({
  template,
  onTemplateChange,
  preview,
  submitting,
  onSubmit,
  framed,
}: BatchScrapePanelProps) {
  const { t } = useTranslation(["tasks", "common"]);
  const overLimit = preview.length > MAX_BATCH_SUBMIT;
  return (
    <Paper withBorder={framed} radius="md" p={framed ? "md" : undefined}>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
        <Stack gap="xs">
          <Text size="sm" fw={600}>
            {t("batchScrape.templateLabel")}
          </Text>
          <Text size="xs" c="dimmed">
            {t("batchScrape.templateDescription")}
          </Text>
          <Textarea
            value={template}
            onChange={(e) => onTemplateChange(e.currentTarget.value)}
            placeholder={"{% for i in (1..50) %}\nMIDV-{{ i | plus: 100 }}\n{% endfor %}"}
            autosize
            minRows={8}
            maxRows={8}
            ff="monospace"
          />
        </Stack>
        <Stack gap="xs">
          <Group gap="xs">
            <Text size="sm" fw={600}>
              {t("batchScrape.previewLabel")}
            </Text>
            {preview.length > 0 && (
              <Badge size="sm" variant="light">
                {preview.length}
              </Badge>
            )}
          </Group>
          <ScrollArea.Autosize
            mah={220}
            type="auto"
            style={{
              border: "1px solid var(--mantine-color-default-border)",
              borderRadius: "var(--mantine-radius-sm)",
            }}
          >
            {preview.length > 0 ? (
              <Code block style={{ border: "none" }}>
                {preview.join("\n")}
              </Code>
            ) : (
              <Text size="sm" c="dimmed" p="sm">
                {t("batchScrape.previewEmpty")}
              </Text>
            )}
          </ScrollArea.Autosize>
        </Stack>
      </SimpleGrid>
      <Group justify="space-between" align="center" mt="md">
        {overLimit ? (
          <Text size="xs" c="red">
            {t("common:validation.maxItems", { limit: MAX_BATCH_SUBMIT })}
          </Text>
        ) : (
          <span />
        )}
        <Button
          onClick={onSubmit}
          loading={submitting}
          disabled={preview.length === 0 || overLimit}
        >
          {t("batchScrape.submit", { count: preview.length })}
        </Button>
      </Group>
    </Paper>
  );
}

/** 分状态取 total; limit=1 只为拿计数, 不拉列表. */
function useTaskStatusTotal(status: TaskStatus | undefined, type: TaskType[] | undefined) {
  const { data } = useQuery({
    ...listTasksOptions({
      query: {
        status: status != null ? [status] : undefined,
        type,
        limit: 1,
      },
    }),
    select: (response) => response.total,
  });
  return data;
}

function TasksPage() {
  const { t } = useTranslation(["tasks", "common", "feeds"]);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const progressByTask = useProgressStore((s) => s.byTask);
  const limit = useUIStore((s) => s.pageSizes.tasks);

  const [submitOpen, setSubmitOpen] = useState(false);
  const statusKey = (search.status ?? []).join(",");
  const typeKey = (search.type ?? []).join(",");
  const listKey = `${search.page}:${statusKey}:${typeKey}`;
  const [opened, setOpened] = useResettingState(() => new Set<number>(), listKey);
  const [focusId, setFocusId] = useResettingState<number | null>(() => null, listKey);
  const [batchOpen, setBatchOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [template, setTemplate] = useState("");
  const [preview, setPreview] = useState<string[]>([]);
  const [batchSubmitting, setBatchSubmitting] = useState(false);
  const narrow = useNarrowViewport();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const bodyRef = useRef<HTMLDivElement>(null);

  const offset = (search.page - 1) * limit;
  const { data, isLoading, isError, error, refetch } = useQuery(
    listTasksOptions({
      query: {
        status: search.status,
        type: search.type,
        offset,
        limit,
        sort_by: "created_at",
        order: "desc",
      },
    }),
  );

  const { data: worker } = useQuery(getTaskWorkerOptions());
  const paused = worker?.paused === true;

  const allTotal = useTaskStatusTotal(undefined, search.type);
  const counts: StatusCounts = {
    all: allTotal,
    running: useTaskStatusTotal("running", search.type),
    queued: useTaskStatusTotal("queued", search.type),
    done: useTaskStatusTotal("done", search.type),
    failed: useTaskStatusTotal("failed", search.type),
  };

  const invalidate = () => {
    invalidateTaskQueries(queryClient);
  };

  const batchMutation = useMutation({
    ...batchTasksMutation(),
    onSuccess: (res, vars) => {
      const action: TaskBatchAction = vars.body.action;
      notifications.show({
        message: t(`batch.${action}`, { count: res.affected ?? 0 }),
        color: "blue",
      });
      invalidate();
    },
    onError: (err) =>
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      }),
  });
  const pauseMutation = useMutation({
    ...pauseTaskWorkerMutation(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: getTaskWorkerQueryKey() });
    },
  });
  const resumeMutation = useMutation({
    ...resumeTaskWorkerMutation(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: getTaskWorkerQueryKey() });
    },
  });

  const cancelFilter = filterBatchBody(search, CANCELABLE_STATUSES);
  const retryFilter = filterBatchBody(search, FAILED_STATUS);
  const deleteDoneFilter = filterBatchBody(search, DONE_STATUS);
  const deleteFailedFilter = filterBatchBody(search, FAILED_STATUS);

  async function handleDeleteTask(taskId: number) {
    const ok = await confirm({
      title: t("confirm.deleteTitle"),
      message: t("confirm.deleteMessage"),
      confirmLabel: t("common:actions.delete"),
    });
    if (!ok) return;
    batchMutation.mutate({ body: { action: "delete", task_ids: [taskId] } });
  }

  async function handleFilterBatch(
    action: TaskBatchAction,
    body: { status: TaskStatus[]; type?: TaskType[] },
    title: string,
    message: string,
    confirmLabel: string,
  ) {
    const ok = await confirm({ title, message, confirmLabel });
    if (!ok) return;
    batchMutation.mutate({ body: { action, ...body } });
  }

  function toggleStatus(status: TaskStatus) {
    const current = search.status ?? [];
    const next = current.includes(status)
      ? current.filter((s) => s !== status)
      : [...current, status];
    void navigate({
      search: (prev) => ({ ...prev, status: next.length ? next : undefined, page: 1 }),
    });
  }

  function clearStatuses() {
    void navigate({ search: (prev) => ({ ...prev, status: undefined, page: 1 }) });
  }

  function toggleType(type: TaskType) {
    const current = search.type ?? [];
    const next = current.includes(type) ? current.filter((tt) => tt !== type) : [...current, type];
    void navigate({
      search: (prev) => ({ ...prev, type: next.length ? next : undefined, page: 1 }),
    });
  }

  function clearTypes() {
    void navigate({ search: (prev) => ({ ...prev, type: undefined, page: 1 }) });
  }

  function clearFilters() {
    void navigate({
      search: (prev) => ({ ...prev, status: undefined, type: undefined, page: 1 }),
    });
  }

  function handleExpandAll(ids: readonly number[]) {
    setFocusId(null);
    setOpened(new Set(ids));
  }

  function handleCollapseAll() {
    setFocusId(null);
    setOpened(new Set());
  }

  function runCancelFilter() {
    if (cancelFilter == null) return;
    void handleFilterBatch(
      "cancel",
      cancelFilter,
      t("confirm.cancelTitle"),
      t("confirm.cancelFilterMessage"),
      t("actions.cancelTask"),
    );
  }

  function runRetryFilter() {
    if (retryFilter == null) return;
    void handleFilterBatch(
      "retry",
      retryFilter,
      t("confirm.retryFilterTitle"),
      t("confirm.retryFilterMessage"),
      t("common:actions.retry"),
    );
  }

  function runClearDoneFilter() {
    if (deleteDoneFilter == null) return;
    void handleFilterBatch(
      "delete",
      deleteDoneFilter,
      t("confirm.clearDoneTitle"),
      t("confirm.clearDoneMessage"),
      t("common:actions.delete"),
    );
  }

  function runClearFailedFilter() {
    if (deleteFailedFilter == null) return;
    void handleFilterBatch(
      "delete",
      deleteFailedFilter,
      t("confirm.clearFailedTitle"),
      t("confirm.clearFailedMessage"),
      t("common:actions.delete"),
    );
  }

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      if (!template.trim()) {
        setPreview([]);
        return;
      }
      engine
        .parseAndRender(template)
        .then((result: string) => {
          const lines = result
            .split("\n")
            .map((l: string) => l.trim())
            .filter((l: string) => l.length > 0);
          // 同番号去重: 后端按 casefold 判重, 这里先对齐, 免得提交数少于预览数.
          setPreview([...new Map(lines.map((line) => [line.toUpperCase(), line])).values()]);
        })
        .catch(() => setPreview([]));
    }, 300);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [template]);

  useEffect(() => {
    if (search.page < 1) return;
    bodyRef.current?.scrollTo(0, 0);
  }, [search.page]);

  async function handleBatchSubmit() {
    setBatchSubmitting(true);
    try {
      const { data: result } = await batchSubmitTasks({
        body: { submissions: preview.map((number) => ({ type: "scrape", number })) },
        throwOnError: true,
      });
      if (result.submitted > 0) {
        notifications.show({
          message: t("common:toast.batchScrapeStarted", { count: result.submitted }),
          color: "blue",
        });
      }
      if (result.missing + result.skipped > 0) {
        notifications.show({
          message: t("common:toast.batchScrapeFailed", { count: result.missing + result.skipped }),
          color: "red",
        });
      }
      setTemplate("");
      setPreview([]);
      setBatchOpen(false);
      invalidate();
    } catch (err) {
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.batchScrapeFailed")),
        color: "red",
      });
    } finally {
      setBatchSubmitting(false);
    }
  }

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const expandableIds = items.filter((task) => childCountOf(task) > 0).map((task) => task.id);
  const canExpand = expandableIds.some((id) => !opened.has(id));
  const showCancel = cancelFilter != null && (counts.running ?? 0) + (counts.queued ?? 0) > 0;
  const showRetry = retryFilter != null && (counts.failed ?? 0) > 0;
  const showClearDone = deleteDoneFilter != null && (counts.done ?? 0) > 0;
  const showClearFailed = deleteFailedFilter != null && (counts.failed ?? 0) > 0;
  const hasBatchActions = showCancel || showRetry || showClearDone || showClearFailed;
  const hasActiveFilter = (search.status?.length ?? 0) > 0 || (search.type?.length ?? 0) > 0;

  const batchActionButtons = (
    <>
      {showCancel && (
        <Button
          size="compact-sm"
          variant="subtle"
          color="orange"
          leftSection={<IconPlayerStopFilled size={14} />}
          loading={batchMutation.isPending}
          onClick={runCancelFilter}
        >
          {t("toolbar.cancel")}
        </Button>
      )}
      {showRetry && (
        <Button
          size="compact-sm"
          variant="subtle"
          leftSection={<IconRefresh size={14} />}
          loading={batchMutation.isPending}
          onClick={runRetryFilter}
        >
          {t("toolbar.retryFailed")}
        </Button>
      )}
      {showClearDone && (
        <Button
          size="compact-sm"
          variant="subtle"
          color="red"
          leftSection={<IconTrashFilled size={14} />}
          loading={batchMutation.isPending}
          onClick={runClearDoneFilter}
        >
          {t("toolbar.clearDone")}
        </Button>
      )}
      {showClearFailed && (
        <Button
          size="compact-sm"
          variant="subtle"
          color="red"
          leftSection={<IconTrashFilled size={14} />}
          loading={batchMutation.isPending}
          onClick={runClearFailedFilter}
        >
          {t("toolbar.clearFailed")}
        </Button>
      )}
    </>
  );

  const treeActionButtons = (
    <>
      <Button
        size="compact-sm"
        variant="subtle"
        leftSection={<IconChevronDownFilled size={14} />}
        disabled={!canExpand}
        onClick={() => handleExpandAll(expandableIds)}
      >
        {t("toolbar.expandAll")}
      </Button>
      <Button
        size="compact-sm"
        variant="subtle"
        leftSection={<IconChevronUp size={14} />}
        disabled={opened.size === 0}
        onClick={handleCollapseAll}
      >
        {t("toolbar.collapseAll")}
      </Button>
    </>
  );

  const renderBatchPanel = (framed: boolean) => (
    <BatchScrapePanel
      template={template}
      onTemplateChange={setTemplate}
      preview={preview}
      submitting={batchSubmitting}
      onSubmit={() => void handleBatchSubmit()}
      framed={framed}
    />
  );

  const statusChips = (
    <StatusFilterChips
      selected={search.status ?? []}
      counts={counts}
      onToggle={toggleStatus}
      onClear={clearStatuses}
    />
  );

  const headerActions = (
    <>
      <Button
        variant="default"
        leftSection={
          paused ? <IconPlayerPlayFilled size={15} /> : <IconPlayerPauseFilled size={15} />
        }
        loading={pauseMutation.isPending || resumeMutation.isPending}
        onClick={() => (paused ? resumeMutation.mutate({}) : pauseMutation.mutate({}))}
      >
        {paused ? t("worker.resume") : t("worker.pause")}
      </Button>
      <Button
        variant={batchOpen ? "light" : "default"}
        leftSection={<IconListDetailsFilled size={15} />}
        aria-expanded={batchOpen}
        onClick={() => setBatchOpen((v) => !v)}
      >
        {t("batchScrape.toggle")}
      </Button>
      <Button leftSection={<IconPlusFilled size={15} />} onClick={() => setSubmitOpen(true)}>
        {t("actions.submit")}
      </Button>
    </>
  );

  const narrowMenu = (
    <Menu position="bottom-end" width={230} shadow="md">
      <Menu.Target>
        <ActionIcon variant="default" size={36} aria-label={t("feeds:columns.actions")}>
          <IconDotsFilled size={16} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item
          leftSection={<IconChevronDownFilled size={14} />}
          disabled={!canExpand}
          onClick={() => handleExpandAll(expandableIds)}
        >
          {t("toolbar.expandAll")}
        </Menu.Item>
        <Menu.Item
          leftSection={<IconChevronUp size={14} />}
          disabled={opened.size === 0}
          onClick={handleCollapseAll}
        >
          {t("toolbar.collapseAll")}
        </Menu.Item>
        <Menu.Divider />
        <Menu.Item
          leftSection={<IconListDetailsFilled size={14} />}
          onClick={() => setBatchOpen(true)}
        >
          {t("batchScrape.toggle")}
        </Menu.Item>
        {hasBatchActions && <Menu.Divider />}
        {showCancel && (
          <Menu.Item
            color="orange"
            leftSection={<IconPlayerStopFilled size={14} />}
            disabled={batchMutation.isPending}
            onClick={runCancelFilter}
          >
            {t("toolbar.cancel")}
          </Menu.Item>
        )}
        {showRetry && (
          <Menu.Item
            leftSection={<IconRefresh size={14} />}
            disabled={batchMutation.isPending}
            onClick={runRetryFilter}
          >
            {t("toolbar.retryFailed")}
          </Menu.Item>
        )}
        {showClearDone && (
          <Menu.Item
            color="red"
            leftSection={<IconTrashFilled size={14} />}
            disabled={batchMutation.isPending}
            onClick={runClearDoneFilter}
          >
            {t("toolbar.clearDone")}
          </Menu.Item>
        )}
        {showClearFailed && (
          <Menu.Item
            color="red"
            leftSection={<IconTrashFilled size={14} />}
            disabled={batchMutation.isPending}
            onClick={runClearFailedFilter}
          >
            {t("toolbar.clearFailed")}
          </Menu.Item>
        )}
      </Menu.Dropdown>
    </Menu>
  );

  return (
    <div className={classes.page} style={{ height: APP_SHELL_MAIN_HEIGHT }}>
      {narrow ? (
        <div className={classes.narrowHead}>
          <PageHead
            group="ops"
            title={t("title")}
            count={allTotal != null ? t("total", { count: allTotal }) : undefined}
          />
          <Group gap={4} wrap="nowrap" ml="auto" style={{ flexShrink: 0 }}>
            <HintedActionIcon
              label={paused ? t("worker.resume") : t("worker.pause")}
              variant={paused ? "filled" : "default"}
              size={36}
              loading={pauseMutation.isPending || resumeMutation.isPending}
              onClick={() => (paused ? resumeMutation.mutate({}) : pauseMutation.mutate({}))}
            >
              {paused ? <IconPlayerPlayFilled size={16} /> : <IconPlayerPauseFilled size={16} />}
            </HintedActionIcon>
            <HintedActionIcon
              label={t("feeds:filter.title")}
              variant={hasActiveFilter ? "filled" : "default"}
              size={36}
              onClick={() => setFilterOpen(true)}
            >
              <IconFilterFilled size={16} />
            </HintedActionIcon>
            {narrowMenu}
            <Button
              size="sm"
              leftSection={<IconPlusFilled size={14} />}
              onClick={() => setSubmitOpen(true)}
            >
              {t("actions.submit")}
            </Button>
          </Group>
        </div>
      ) : (
        <PageHead
          group="ops"
          title={t("title")}
          count={allTotal != null ? t("total", { count: allTotal }) : undefined}
          description={t("pageDescription")}
          actions={headerActions}
        />
      )}

      <TaskStatStrip counts={counts} paused={paused} />

      <div className={classes.filterRow}>
        {statusChips}
        {!narrow && (
          <div className={classes.filterRight}>
            <TypeFilterMenu
              selected={search.type ?? []}
              onToggle={toggleType}
              onClear={clearTypes}
            />
          </div>
        )}
      </div>

      {!narrow && (
        <div className={classes.collapseWrap}>
          <Collapse expanded={batchOpen}>{renderBatchPanel(true)}</Collapse>
        </div>
      )}

      <div className={classes.panel}>
        <div className={classes.panelHead}>
          <div className={classes.panelTitle}>
            {t("panel.title")}
            <span className={classes.panelCount}>{total}</span>
          </div>
          {!narrow && (
            <div className={classes.panelTools}>
              {batchActionButtons}
              {hasBatchActions && <span className={classes.toolDivider} aria-hidden />}
              {treeActionButtons}
              <PageSizeSelect
                sizeKey="tasks"
                onChanged={() => void navigate({ search: (prev) => ({ ...prev, page: 1 }) })}
              />
            </div>
          )}
        </div>

        {!narrow && (
          <div className={classes.columnHead} aria-hidden>
            <span>{t("table.task")}</span>
            <span>{t("table.progress")}</span>
            <span>{t("table.status")}</span>
            <span>{t("table.started")}</span>
            <span className={classes.columnRight}>{t("table.duration")}</span>
            <span />
          </div>
        )}

        <div ref={bodyRef} className={classes.panelBody}>
          {isError ? (
            <div className={classes.state}>
              <Text c="red" size="sm">
                {t("listLoadFailed")}
              </Text>
              <Text c="dimmed" size="xs" ta="center" className={classes.errorDetail}>
                {extractErrorMessage(error, t("common:toast.operationFailed"))}
              </Text>
              <Button size="xs" variant="default" onClick={() => void refetch()}>
                {t("common:actions.retry")}
              </Button>
            </div>
          ) : isLoading && items.length === 0 ? (
            <div className={classes.state}>
              <Text c="dimmed" size="sm">
                {t("common:status.loading")}
              </Text>
            </div>
          ) : items.length === 0 ? (
            <div className={classes.state}>
              <span className={classes.stateIcon}>
                <IconListDetailsFilled size={18} />
              </span>
              <span className={classes.stateText}>
                {hasActiveFilter ? t("emptyFiltered") : t("emptyDescription")}
              </span>
              {hasActiveFilter ? (
                <Button size="sm" variant="default" onClick={clearFilters}>
                  {t("filters.clear")}
                </Button>
              ) : (
                <Button
                  size="sm"
                  leftSection={<IconPlusFilled size={14} />}
                  onClick={() => setSubmitOpen(true)}
                >
                  {t("actions.submit")}
                </Button>
              )}
            </div>
          ) : (
            <TaskTree
              tasks={items}
              progressByTask={progressByTask}
              opened={opened}
              focusId={focusId}
              onToggle={(id) => {
                const closing = opened.has(id);
                setOpened((prev) => {
                  const next = new Set(prev);
                  if (closing) next.delete(id);
                  else next.add(id);
                  return next;
                });
                setFocusId(closing ? null : id);
              }}
              actions={{
                onCancel: (taskId) =>
                  batchMutation.mutate({ body: { action: "cancel", task_ids: [taskId] } }),
                onRetry: (taskId) =>
                  batchMutation.mutate({ body: { action: "retry", task_ids: [taskId] } }),
                onDelete: (taskId) => void handleDeleteTask(taskId),
                pending: batchMutation.isPending,
              }}
            />
          )}
        </div>

        {totalPages > 1 && (
          <div className={classes.panelFoot}>
            <ListPagination
              totalPages={totalPages}
              page={search.page}
              onChange={(page) => void navigate({ search: (prev) => ({ ...prev, page }) })}
            />
          </div>
        )}
      </div>

      {narrow ? (
        <>
          <Drawer
            opened={filterOpen}
            onClose={() => setFilterOpen(false)}
            title={t("feeds:filter.title")}
            position="bottom"
            size="65%"
          >
            <Stack gap="md">
              <Stack gap="xs">
                <Text size="sm" fw={600}>
                  {t("detail.status")}
                </Text>
                <div className={classes.drawerChips}>{statusChips}</div>
              </Stack>
              <Stack gap="xs">
                <Text size="sm" fw={600}>
                  {t("submit.typeLabel")}
                </Text>
                <Group gap="xs" wrap="wrap">
                  <TypeFilterChips selected={search.type ?? []} onToggle={toggleType} />
                </Group>
              </Stack>
              <PageSizeSelect
                sizeKey="tasks"
                onChanged={() => void navigate({ search: (prev) => ({ ...prev, page: 1 }) })}
              />
            </Stack>
          </Drawer>

          <Drawer
            opened={batchOpen}
            onClose={() => setBatchOpen(false)}
            title={t("batchScrape.toggle")}
            position="bottom"
            size="65%"
          >
            {renderBatchPanel(false)}
          </Drawer>
        </>
      ) : null}

      <TaskSubmitModal opened={submitOpen} onClose={() => setSubmitOpen(false)} />
    </div>
  );
}
