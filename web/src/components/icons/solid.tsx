import type { IconProps as TablerIconProps, Icon as TablerIcon } from "@tabler/icons-react";

/**
 * 设计稿里需要但 Tabler 没有实心变体的图标.
 *
 * 统一 24 网格、`fill: currentColor`, 与 @tabler/icons 的 *Filled 图标同规格混用;
 * 因此签名对齐 Tabler 的 `Icon` 类型 (含 stroke 等可忽略属性), 便于共用侧栏图标表.
 */
export type IconProps = TablerIconProps;
export type IconComponent = TablerIcon;

function base({ size = 17, stroke: _stroke, ...rest }: IconProps) {
  return {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "currentColor",
    xmlns: "http://www.w3.org/2000/svg",
    "aria-hidden": true,
    focusable: false,
    ...rest,
  } as const;
}

/** 实心 RSS: 左下角发射点 + 两道弧. */
export function RssFilledIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="6" cy="18" r="2.4" />
      <path d="M4 10.4v3.1A6.5 6.5 0 0 1 10.5 20h3.1A9.6 9.6 0 0 0 4 10.4Z" />
      <path d="M4 4v3.1A12.9 12.9 0 0 1 16.9 20H20A16 16 0 0 0 4 4Z" />
    </svg>
  );
}

/** 实心双人: 后一位在右下角压出缺口. */
export function UsersFilledIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="9" cy="7.5" r="3.5" />
      <path d="M2.5 19.5c0-3.6 2.9-6.5 6.5-6.5s6.5 2.9 6.5 6.5v.5h-13v-.5Z" />
      <circle cx="17" cy="8.5" r="2.6" />
      <path d="M17 13.2c2.6 0 4.7 2 4.9 4.6l.1 2.2h-4.2c0-2.3-.8-4.4-2.2-6a6.6 6.6 0 0 1 1.4-.8Z" />
    </svg>
  );
}
