import { Tooltip } from "@mantine/core";
import type { ReactNode } from "react";
import classes from "./overlay-tag.module.css";

/** 语义色, 与 DESIGN.md「芯片与标签」的状态色一一对应. */
export type OverlayTone = "blue" | "green" | "red" | "violet" | "gold" | "cyan" | "gray";

interface OverlayTagProps {
  tone: OverlayTone;
  children: ReactNode;
  /** 标签内图标 (12–13px), 颜色继承标签文字. */
  icon?: ReactNode;
  /** 压在图片上时垫深底; 表格或面板内用 inline. */
  surface?: "media" | "inline";
  title?: string;
}

/**
 * 语义标签: 20px 高、4px 圆角、等宽 9.5px, 以描边 + 小比例底色表达状态.
 *
 * 字幕 / 无码 / VR / 4K 的色板只在 DESIGN.md 定义, Mantine 调色板与之不同, 因此不经过
 * `color` 属性, 直接取项目 token.
 */
export function OverlayTag({ tone, children, icon, surface = "inline", title }: OverlayTagProps) {
  const tag = (
    <span className={classes.tag} data-tone={tone} data-surface={surface}>
      {icon}
      <span className={classes.label}>{children}</span>
    </span>
  );
  if (title == null) return tag;
  return <Tooltip label={title}>{tag}</Tooltip>;
}
