import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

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

const GROUP_LABEL: Record<
  Exclude<PageGroup, "none">,
  "nav.groups.browse" | "nav.groups.manage" | "nav.groups.ops" | "nav.settings"
> = {
  browse: "nav.groups.browse",
  manage: "nav.groups.manage",
  ops: "nav.groups.ops",
  settings: "nav.settings",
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
  const { t } = useTranslation("common");
  const eyebrow = eyebrowOverride ?? (group === "none" ? null : t(GROUP_LABEL[group]));

  return (
    <div className="am-page-head">
      <div style={{ minWidth: 0 }}>
        {eyebrow != null && (
          <div className="am-eyebrow">
            {eyebrow}
            {group !== "settings" && typeof title === "string" ? ` / ${title}` : null}
          </div>
        )}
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
