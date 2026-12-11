import type { ReactNode } from "react";

type PageGroup =
  | "browse"
  | "people"
  | "taxonomy"
  | "feeds"
  | "saved"
  | "plugins"
  | "library"
  | "manual"
  | "ops"
  | "settings"
  | "none";

export interface PageHeadProps {
  /** 标头 overline 的分组, 与侧栏分组无一一对应 (见 GROUP_LABEL). */
  group?: PageGroup;
  /** 覆盖 overline 的分组名与副标题整行. */
  eyebrow?: ReactNode;
  /** 覆盖 overline 中斜杠后的部分, 默认取 title; 二级页面用它写上级路径. */
  eyebrowLabel?: ReactNode;
  /** 标题上方的中文面包屑, 末级为当前页 (见 DESIGN.md 二级页面). */
  breadcrumb?: ReactNode;
  title: ReactNode;
  /** 标题后的 mono 计数, 如条目数. */
  count?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}

/**
 * 标头的分组标识用英文 overline.
 *
 * 与侧栏的中文分组名分开: 侧栏要读, 标头只做版面锚点 (见 DESIGN.md 各屏标头).
 */
const GROUP_LABEL: Record<Exclude<PageGroup, "none">, string> = {
  browse: "BROWSE",
  people: "PEOPLE",
  taxonomy: "TAXONOMY",
  feeds: "FEEDS",
  saved: "SAVED",
  plugins: "PLUGINS",
  library: "LIBRARY",
  manual: "MANUAL",
  ops: "OPS",
  settings: "SETTINGS",
};

/**
 * 页面标头: mono eyebrow + display 标题 + 可选说明与右侧动作.
 *
 * 二级页面另有自己的面包屑与标题, 不要套两层.
 */
export function PageHead({
  group = "none",
  eyebrow: eyebrowOverride,
  eyebrowLabel,
  breadcrumb,
  title,
  count,
  description,
  actions,
}: PageHeadProps) {
  const label = eyebrowLabel ?? title;
  const eyebrow =
    eyebrowOverride ??
    (group === "none"
      ? null
      : typeof label === "string" || typeof label === "number"
        ? `${GROUP_LABEL[group]} / ${label}`
        : GROUP_LABEL[group]);

  return (
    <div className="am-page-head">
      <div style={{ minWidth: 0 }}>
        {breadcrumb != null && <div className="am-breadcrumb">{breadcrumb}</div>}
        {eyebrow != null && <div className="am-eyebrow">{eyebrow}</div>}
        <h1 className="am-page-title">
          {title}
          {count != null && <span className="am-page-count">{count}</span>}
        </h1>
        {description != null && <p className="am-page-sub">{description}</p>}
      </div>
      {actions != null && <div className="am-page-actions">{actions}</div>}
    </div>
  );
}
