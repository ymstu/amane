import { PageHead } from "@/components/layout/page-head";
import { Badge, Button, Group, Select, Stack, Text, TextInput, Tooltip } from "@mantine/core";
import { IconAlertCircleFilled, IconInfoCircleFilled, IconTrashFilled } from "@tabler/icons-react";
import {
  IconClockFilled,
  IconDownloadFilled,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconSearchFilled,
} from "@/components/icons/solid";
import { createFileRoute } from "@tanstack/react-router";
import { filter, LiqeError, parse } from "liqe";
import { useMemo, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Virtuoso, type VirtuosoHandle } from "react-virtuoso";
import { FilterChip } from "@/components/common/filter-chip";
import { APP_SHELL_MAIN_HEIGHT } from "@/components/layout/app-shell-metrics";
import { useNarrowViewport } from "@/hooks/use-narrow-viewport";
import { downloadLogs } from "@/lib/log/download";
import { LogKvPairs } from "@/components/log/log-kv";
import { LogRowBreak } from "@/components/log/log-row-break";
import { LogTimestamp } from "@/components/log/log-timestamp";
import { type LogEntry, type LogLevel, logLevelMantineColor, useLogStore } from "@/stores/logs";
import { useUIStore } from "@/stores/ui";
import classes from "@/routes/logs.module.css";

export const Route = createFileRoute("/logs")({ component: LogsPage });

/** 级别芯片按严重度递增排列, DEBUG 在最后; CRITICAL 是后端独有级别, 跟在末尾. */
const LEVEL_CHIP_ORDER: readonly LogLevel[] = ["INFO", "WARNING", "ERROR", "DEBUG", "CRITICAL"];

/** 进入页 / 打开自动滚动: 滚到 scroller 真正的底, 而不是把末项 align end (单行会裁掉下边距). */
function pinLogList(ref: RefObject<VirtuosoHandle | null>) {
  ref.current?.scrollTo({ top: Number.MAX_SAFE_INTEGER });
}

function LogListFooter() {
  return <div style={{ height: 8 }} />;
}

const LOG_VIRTUOSO_COMPONENTS = { Footer: LogListFooter };

function matchesText(entry: LogEntry, query: string): boolean {
  try {
    const ast = parse(query);
    return filter(ast, [entry]).length > 0;
  } catch (err) {
    if (err instanceof LiqeError) {
      const needle = query.toLowerCase();
      return (
        entry.message.toLowerCase().includes(needle) || entry.source.toLowerCase().includes(needle)
      );
    }
    throw err;
  }
}

function renderLogRow(_index: number, entry: LogEntry) {
  return <LogRow entry={entry} />;
}

/**
 * 判定「已滚到底」的余量.
 * 宽屏行高约 40px, 200px 相当于未滑过数行仍判定在底部;
 * 窄屏行高随消息换行涨到 100px 以上, 沿用该值会使上滑阅读被 `followOutput` 重新滚到底端.
 */
type LogRange = "all" | "1h" | "24h";

const LOG_RANGE_MS: Record<LogRange, number | null> = {
  all: null,
  "1h": 60 * 60 * 1000,
  "24h": 24 * 60 * 60 * 1000,
};

const AT_BOTTOM_THRESHOLD = 200;
const NARROW_AT_BOTTOM_THRESHOLD = 40;

function LogVirtuoso({
  data,
  autoScroll,
  virtuosoRef,
}: {
  data: LogEntry[];
  autoScroll: boolean;
  virtuosoRef: RefObject<VirtuosoHandle | null>;
}) {
  const narrow = useNarrowViewport();
  const didPinBottom = useRef(false);
  return (
    <Virtuoso
      ref={virtuosoRef}
      style={{ height: "100%" }}
      data={data}
      atBottomThreshold={narrow ? NARROW_AT_BOTTOM_THRESHOLD : AT_BOTTOM_THRESHOLD}
      initialTopMostItemIndex={data.length - 1}
      followOutput={autoScroll ? () => "auto" : false}
      components={LOG_VIRTUOSO_COMPONENTS}
      itemsRendered={() => {
        if (didPinBottom.current) return;
        didPinBottom.current = true;
        pinLogList(virtuosoRef);
      }}
      itemContent={renderLogRow}
    />
  );
}

function LogRow({ entry }: { entry: LogEntry }) {
  return (
    <Group
      gap="sm"
      wrap="nowrap"
      px="sm"
      py={6}
      align="flex-start"
      style={{ borderBottom: "1px solid var(--mantine-color-default-border)" }}
    >
      <LogTimestamp timestamp={entry.timestamp} />
      <Badge
        size="xs"
        color={logLevelMantineColor(entry.level)}
        variant="light"
        style={{ flexShrink: 0 }}
      >
        {entry.level}
      </Badge>
      <Text
        component="span"
        size="xs"
        c="dimmed"
        ff="monospace"
        style={{ flexShrink: 0, minWidth: 90 }}
        lineClamp={1}
        visibleFrom="sm"
      >
        {entry.source}
      </Text>
      <Text component="span" size="sm" style={{ flex: 1, minWidth: 0, wordBreak: "break-word" }}>
        <Text component="span" fw={700}>
          {entry.message}
        </Text>
        <LogKvPairs entry={entry} />
      </Text>
      <LogRowBreak />
    </Group>
  );
}

function LogsPage() {
  const { t } = useTranslation(["logs", "common"]);
  const entries = useLogStore((s) => s.entries);
  const clear = useLogStore((s) => s.clear);
  const autoScroll = useUIStore((s) => s.autoScroll);
  const setAutoScroll = useUIStore((s) => s.setAutoScroll);
  const levelFilter = useUIStore((s) => s.logLevelFilter);
  const setLevelFilter = useUIStore((s) => s.setLogLevelFilter);

  const [query, setQuery] = useState("");
  const [range, setRange] = useState<LogRange>("all");
  const virtuosoRef = useRef<VirtuosoHandle>(null);

  /**
   * 时间范围只筛前端缓冲: 日志由 WebSocket 推入, 后端没有按时间查询的接口.
   * 以缓冲里最新一条为基准, 不用 Date.now() —— 渲染期读时钟会让结果随重渲染漂移.
   */
  const ranged = useMemo(() => {
    const span = LOG_RANGE_MS[range];
    if (span == null) {
      return entries;
    }
    let newest = 0;
    for (const entry of entries) {
      if (entry.timestamp > newest) {
        newest = entry.timestamp;
      }
    }
    if (newest === 0) {
      return entries;
    }
    const cutoff = newest - span;
    return entries.filter((entry) => entry.timestamp >= cutoff);
  }, [entries, range]);

  function toggleLevel(level: LogLevel) {
    setLevelFilter(
      levelFilter.includes(level)
        ? levelFilter.filter((l) => l !== level)
        : [...levelFilter, level],
    );
  }

  const { items: filtered, error: queryError } = useMemo(() => {
    const byLevel =
      levelFilter.length === 0 ? ranged : ranged.filter((e) => levelFilter.includes(e.level));
    const q = query.trim();
    if (!q) return { items: byLevel, error: null };
    try {
      parse(q);
    } catch (err) {
      return {
        items: byLevel,
        error: err instanceof LiqeError ? err.message : t("common:status.error"),
      };
    }
    return { items: byLevel.filter((e) => matchesText(e, q)), error: null };
  }, [ranged, levelFilter, query, t]);

  function handleAutoScrollChange(checked: boolean) {
    setAutoScroll(checked);
    if (checked) pinLogList(virtuosoRef);
  }

  // 芯片与右栏都读同一份缓冲, 计数与实际可筛出的条数一致; 不另外请求后端.
  const levelCounts = useMemo(() => {
    const counts = new Map<LogLevel, number>();
    for (const entry of ranged) {
      counts.set(entry.level, (counts.get(entry.level) ?? 0) + 1);
    }
    return counts;
  }, [ranged]);

  const sources = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of ranged) {
      counts.set(entry.source, (counts.get(entry.source) ?? 0) + 1);
    }
    return [...counts.entries()].toSorted((left, right) => right[1] - left[1]).slice(0, 8);
  }, [ranged]);

  function filterBySource(source: string) {
    setQuery(`source:"${source}"`);
  }

  return (
    <Stack gap="md" style={{ height: APP_SHELL_MAIN_HEIGHT, overflow: "hidden" }}>
      <PageHead
        group="ops"
        title={t("title")}
        count={t("lineCount", { count: ranged.length })}
        description={t("description")}
        actions={
          <Group gap="xs">
            <Button
              size="sm"
              radius={999}
              variant="default"
              leftSection={
                autoScroll ? (
                  <IconPlayerPauseFilled size={14} />
                ) : (
                  <IconPlayerPlayFilled size={14} />
                )
              }
              aria-pressed={autoScroll}
              onClick={() => handleAutoScrollChange(!autoScroll)}
            >
              {t("actions.autoScroll")}
            </Button>
            <Button
              size="sm"
              variant="default"
              leftSection={<IconDownloadFilled size={14} />}
              disabled={filtered.length === 0}
              onClick={() => downloadLogs(filtered)}
            >
              {t("actions.download")}
            </Button>
            <Button
              size="sm"
              variant="light"
              color="red"
              leftSection={<IconTrashFilled size={14} />}
              onClick={clear}
            >
              {t("actions.clear")}
            </Button>
          </Group>
        }
      />

      <div className={classes.toolbar}>
        <FilterChip
          label={t("all")}
          count={ranged.length}
          active={levelFilter.length === 0}
          onClick={() => setLevelFilter([])}
        />
        {LEVEL_CHIP_ORDER.map((level) => (
          <FilterChip
            key={level}
            label={level}
            count={levelCounts.get(level) ?? 0}
            active={levelFilter.includes(level)}
            onClick={() => toggleLevel(level)}
          />
        ))}
        <span className={classes.sep} aria-hidden />
        <TextInput
          className={classes.search}
          leftSection={<IconSearchFilled size={16} />}
          placeholder={t("searchPlaceholder")}
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
          error={queryError}
          rightSection={
            <Tooltip label={t("queryHelp.fallback")} multiline w={240}>
              <IconInfoCircleFilled size={16} style={{ opacity: 0.6 }} />
            </Tooltip>
          }
        />
        <Select
          className={classes.range}
          size="xs"
          w={150}
          value={range}
          allowDeselect={false}
          aria-label={t("range.label")}
          leftSection={<IconClockFilled size={14} />}
          data={(["all", "1h", "24h"] as const).map((value) => ({
            value,
            label: t(`range.${value}`),
          }))}
          onChange={(value) => {
            if (value != null) {
              setRange(value as LogRange);
            }
          }}
        />
      </div>

      <div className={classes.body}>
        <div className={classes.panel}>
          <div className={classes.panelHead}>
            <span className={classes.live} aria-hidden />
            <span className={classes.panelTitle}>{t("live")}</span>
            <span className={classes.panelMeta}>{t("lineCount", { count: filtered.length })}</span>
          </div>
          {filtered.length === 0 ? (
            <div className={classes.empty}>
              <IconAlertCircleFilled size={16} style={{ opacity: 0.5 }} />
              <Text c="dimmed" size="sm">
                {entries.length === 0 ? t("empty") : t("noMatch")}
              </Text>
            </div>
          ) : (
            <LogVirtuoso data={filtered} autoScroll={autoScroll} virtuosoRef={virtuosoRef} />
          )}
        </div>

        <aside className={classes.rail}>
          <div className={classes.railCard}>
            <div className={classes.railHead}>
              <span className={classes.railTitle}>{t("sources.title")}</span>
              <span className={classes.railMeta}>{t("sources.current")}</span>
            </div>
            <div className={classes.railBody}>
              {sources.length === 0 ? (
                <Text size="xs" c="dimmed" py={6}>
                  {t("sources.empty")}
                </Text>
              ) : (
                sources.map(([source, count]) => (
                  <button
                    key={source}
                    type="button"
                    className={classes.sourceRow}
                    onClick={() => filterBySource(source)}
                  >
                    <span className={classes.sourceName}>{source}</span>
                    <span className={classes.sourceCount}>{count}</span>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className={classes.railCard}>
            <div className={classes.railHead}>
              <span className={classes.railTitle}>{t("syntax.title")}</span>
            </div>
            <div className={classes.railBodySyntax}>
              {(["byLevel", "bySource", "fullText", "exclude"] as const).map((key) => (
                <div key={key} className={classes.syntaxRow}>
                  <code className={classes.syntaxCode}>{t(`syntax.${key}.code`)}</code>
                  <span className={classes.syntaxLabel}>{t(`syntax.${key}.label`)}</span>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </Stack>
  );
}
