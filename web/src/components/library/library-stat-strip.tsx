import classes from "./library-stat-strip.module.css";

export interface LibraryStatItem {
  label: string;
  value: string;
  note: string;
  tone?: "ok" | "warn";
}

function statValueClass(tone: LibraryStatItem["tone"]): string {
  if (tone === "ok") return `${classes.statValue} ${classes.statValueOk}`;
  if (tone === "warn") return `${classes.statValue} ${classes.statValueWarn}`;
  return classes.statValue;
}

/** 统计条: 4 等分卡片, mono 标签 + display 数字 + 说明. 数字都由调用方从真实数据算好. */
export function LibraryStatStrip({ items }: { items: LibraryStatItem[] }) {
  return (
    <div className={classes.statGrid}>
      {items.map((item) => (
        <div key={item.label} className={classes.stat}>
          <div className={classes.statLabel}>{item.label}</div>
          <div className={statValueClass(item.tone)}>{item.value}</div>
          <div className={classes.statNote}>{item.note}</div>
        </div>
      ))}
    </div>
  );
}
