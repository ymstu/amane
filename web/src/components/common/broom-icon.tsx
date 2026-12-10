import type { IconProps } from "@/components/icons/solid";

/**
 * 扫帚. Tabler 图标集没有 broom, 轮廓取自 lucide-static v1.64.0 的 broom (ISC), 填成实心.
 * 与 `components/icons/solid` 同规格: 24 网格、`fill: currentColor`, 混用时不显突兀.
 */
export function BroomIcon({ size = 16 }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden
    >
      <path d="M13.4 7.9 21.1 1.2 22.8 3.1 15.1 9.8 13.4 7.9Z" />
      <path d="M12.9 11.1a2.6 2.6 0 0 0-.4-3.2L10.4 5.8a2.6 2.6 0 0 0-3.2-.4l-7 4.1a1.3 1.3 0 0 0-.26 2.04l6.2 6.2a1.3 1.3 0 0 0 2.04-.26l4.72-6.38Z" />
    </svg>
  );
}
