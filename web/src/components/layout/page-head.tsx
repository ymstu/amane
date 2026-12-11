import type { ReactNode } from "react";

type PageGroup = "browse" | "manage" | "ops" | "settings" | "none";

export interface PageHeadProps {
  /** 侧栏分组, 用于标头的 mono 面包屑 (设置页不属于侧栏, 用 settings). */
  group?: PageGroup;
  /** 覆盖分组名: 二级页面用上级页面的名字做面包屑, 如「分类 / 标签」. */
  eyebrow?: ReactNode;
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
  manage: "MANAGE",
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
  title,
  count,
  description,
  actions,
}: PageHeadProps) {
  const eyebrow =
    eyebrowOverride ??
    (group === "none"
      ? null
      : typeof title === "string"
        ? `${GROUP_LABEL[group]} / ${title}`
        : GROUP_LABEL[group]);

  return (
    <div className="am-page-head">
      <div style={{ minWidth: 0 }}>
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
