import { downloadText, downloadTimestamp } from "@/lib/download";
import { LOG_ENTRY_BASE_KEYS, type LogEntry } from "@/stores/logs";

function extraFields(entry: LogEntry): string {
  return Object.entries(entry)
    .filter(([key]) => !LOG_ENTRY_BASE_KEYS.has(key))
    .map(([key, value]) => `${key}=${typeof value === "string" ? value : JSON.stringify(value)}`)
    .join(" ");
}

/** 下载当前筛选后的日志缓冲; 格式与日志流一致, 可直接用文本工具查看. */
export function downloadLogs(entries: readonly LogEntry[]): void {
  const lines = entries.map((entry) => {
    const extras = extraFields(entry);
    const line = `${new Date(entry.timestamp).toISOString()} ${entry.level.padEnd(8)} ${entry.source} ${entry.message}`;
    return extras ? `${line} ${extras}` : line;
  });
  downloadText(`amane-logs-${downloadTimestamp()}.log`, `${lines.join("\n")}\n`);
}
