import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useConfig } from "@/hooks/use-config";
import { useLogStore, type LogEntry } from "@/stores/logs";
import classes from "./feed-source-insights.module.css";

const RECENT_LIMIT = 5;

function isFeedLog(entry: LogEntry): boolean {
  return entry.source.includes("feed") || entry.message.startsWith("feed ");
}

function clock(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function levelTone(level: string): "info" | "warn" | "error" {
  if (level === "ERROR" || level === "CRITICAL") return "error";
  if (level === "WARNING") return "warn";
  return "info";
}

/**
 * 订阅源页下半部: 抓取测试与抓取策略.
 *
 * 抓取测试取实时日志里与订阅抓取相关的最近几条; 策略值来自后端网络配置,
 * 不在此处硬编码默认值, 配置未加载时显示占位.
 */
export function FeedSourceInsights() {
  const { t } = useTranslation("feeds");
  const entries = useLogStore((s) => s.entries);
  const { data: config } = useConfig();
  const recent = useMemo(
    () => entries.filter(isFeedLog).slice(-RECENT_LIMIT).toReversed(),
    [entries],
  );
  const network = config?.network;

  return (
    <div className={classes.split}>
      <section className={classes.card}>
        <div className={classes.cardHead}>
          <span className={classes.title}>{t("sources.testTitle")}</span>
          <span className={classes.meta}>{t("sources.testRecent")}</span>
        </div>
        <div className={classes.logBox}>
          {recent.length === 0 ? (
            <span className={classes.empty}>{t("sources.testEmpty")}</span>
          ) : (
            recent.map((entry) => (
              <div className={classes.logLine} key={entry.id}>
                <span className={classes.logTime}>{clock(entry.timestamp)}</span>
                <span className={classes.logLevel} data-tone={levelTone(entry.level)}>
                  {entry.level}
                </span>
                <span className={classes.logMessage}>
                  <span className={classes.logSource}>{entry.source}</span>
                  {" · "}
                  {entry.message}
                </span>
              </div>
            ))
          )}
        </div>
      </section>

      <aside className={classes.card}>
        <div className={classes.cardHead}>
          <span className={classes.title}>{t("sources.policyTitle")}</span>
        </div>
        <div className={classes.pad}>
          <div className={classes.kv}>
            <span>{t("sources.policyTimeout")}</span>
            <span className={classes.value}>
              {network?.timeout != null ? t("sources.seconds", { value: network.timeout }) : "—"}
            </span>
          </div>
          <div className={classes.kv}>
            <span>{t("sources.policyRetry")}</span>
            <span className={classes.value}>
              {network?.max_retries != null
                ? t("sources.times", { value: network.max_retries })
                : "—"}
            </span>
          </div>
          <div className={classes.kv}>
            <span>{t("sources.policyRateLimit")}</span>
            <span className={classes.value}>
              {network?.default_rate_limit != null
                ? t("sources.seconds", { value: network.default_rate_limit })
                : "—"}
            </span>
          </div>
          <div className={classes.kv}>
            <span>{t("sources.policyDedupe")}</span>
            <span className={classes.value}>{t("sources.dedupeByNumber")}</span>
          </div>
        </div>
      </aside>
    </div>
  );
}
