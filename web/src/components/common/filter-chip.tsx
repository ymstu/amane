import type { ReactNode } from "react";
import classes from "./filter-chip.module.css";

export interface FilterChipProps {
  label: ReactNode;
  /** 尾随计数, 等宽字体. */
  count?: ReactNode;
  /** 前置图标 (12–13px). */
  icon?: ReactNode;
  active?: boolean;
  onClick?: () => void;
  title?: string;
}

/**
 * 筛选芯片: 药丸形, 选中时蓝底蓝边.
 *
 * 页面自带的筛选条统一用它, 不要各自写一套 chip 样式.
 */
export function FilterChip({
  label,
  count,
  icon,
  active = false,
  onClick,
  title,
}: FilterChipProps) {
  return (
    <button
      type="button"
      className={classes.chip}
      data-active={active ? "true" : "false"}
      aria-pressed={active}
      onClick={onClick}
      title={title}
    >
      {icon != null && <span className={classes.chipIcon}>{icon}</span>}
      {label}
      {count != null && <span className={classes.count}>{count}</span>}
    </button>
  );
}
