import { Progress, Text, UnstyledButton } from "@mantine/core";
import { useReducedMotion } from "@mantine/hooks";
import { useTranslation } from "react-i18next";
import type { StatusCounts, StatusFilter } from "@/components/network-check/network-check-meta";
import classes from "@/components/network-check/network-check.module.css";

interface NetworkCheckSummaryProps {
  counts: StatusCounts;
  /** 已探测来源的平均耗时; 没有可统计的来源时为 null. */
  avgElapsed: number | null;
  /** 该次检测完成的时间戳 (毫秒); 汇总只在结果存在时渲染, 因此不必考虑未检测. */
  checkedAt: number;
  checking: boolean;
  /** 当前筛选状态; null 表示不筛选. */
  filter: StatusFilter | null;
  onFilterChange: (status: StatusFilter) => void;
}

/**
 * 结果统计条.
 *
 * 四张等分卡片给出这次检测的整体结论; 可访问 / 不可访问 / 未探测三张同时是筛选入口,
 * 点击即筛, 再点取消 —— 数字块既是统计也是筛选器, 因此筛选态只影响下方列表.
 * 平均延迟没有对应的筛选语义, 只作展示.
 */
export function NetworkCheckSummary({
  counts,
  avgElapsed,
  checkedAt,
  checking,
  filter,
  onFilterChange,
}: NetworkCheckSummaryProps) {
  const { t } = useTranslation("networkCheck");
  const reducedMotion = useReducedMotion();
  // 分子分母都只取真正探测过的来源: skipped 不是「不可访问」, 计入分母会把可用的来源报成不可用.
  const probed = counts.ok + counts.failed;
  const ratio = probed === 0 ? null : Math.round((counts.ok / probed) * 100);

  return (
    <div className={classes.statArea}>
      <div className={classes.statStrip}>
        <UnstyledButton
          className={classes.statCard}
          data-status="ok"
          data-active={filter === "ok" || undefined}
          aria-pressed={filter === "ok"}
          onClick={() => onFilterChange("ok")}
        >
          <span className={classes.statLabel}>{t("stats.online")}</span>
          <span className={classes.statNumber}>
            {counts.ok}
            <span className={classes.statOf}>/{counts.total}</span>
          </span>
          <span className={classes.statNote}>
            {ratio == null
              ? t("stats.noProbe")
              : t("stats.onlineNote", { value: ratio, total: counts.total })}
          </span>
        </UnstyledButton>

        <div className={classes.statCard} data-status="latency">
          <span className={classes.statLabel}>{t("stats.latency")}</span>
          <span className={classes.statNumber}>
            {avgElapsed == null ? t("emptyValue") : t("elapsedMs", { value: avgElapsed })}
          </span>
          <span className={classes.statNote}>{t("stats.latencyNote")}</span>
        </div>

        <UnstyledButton
          className={classes.statCard}
          data-status="failed"
          data-active={filter === "failed" || undefined}
          aria-pressed={filter === "failed"}
          onClick={() => onFilterChange("failed")}
        >
          <span className={classes.statLabel}>{t("stats.failed")}</span>
          <span className={classes.statNumber}>{counts.failed}</span>
          <span className={classes.statNote}>{t("stats.failedNote")}</span>
        </UnstyledButton>

        <UnstyledButton
          className={classes.statCard}
          data-status="skipped"
          data-active={filter === "skipped" || undefined}
          aria-pressed={filter === "skipped"}
          onClick={() => onFilterChange("skipped")}
        >
          <span className={classes.statLabel}>{t("stats.skipped")}</span>
          <span className={classes.statNumber}>{counts.skipped}</span>
          <span className={classes.statNote}>{t("stats.skippedNote")}</span>
        </UnstyledButton>
      </div>

      <div className={classes.statMeta}>
        <Text size="xs" c="dimmed">
          {t("lastChecked", { time: new Date(checkedAt).toLocaleString() })}
          {" · "}
          {t("summary.total", { total: counts.total })}
        </Text>
      </div>

      {/* 重新检测时保留上一次结论: 结论不清空, 只用进度线说明新的一轮还在跑. */}
      {checking ? (
        <Progress
          mt="sm"
          size="xs"
          radius="xl"
          value={100}
          striped
          animated={!reducedMotion}
          transitionDuration={200}
        />
      ) : null}
    </div>
  );
}
