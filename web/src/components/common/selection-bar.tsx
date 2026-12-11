import { IconXFilled } from "@/components/icons/solid";
import { Text } from "@mantine/core";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import classes from "./selection-bar.module.css";

export interface SelectionBarProps {
  count: number;
  /** 次要说明 (如合并指引); 仅在有选中时显示, 不另占一行. */
  hint?: ReactNode;
  /** 清除选择的入口; 省略则不显示关闭按钮. */
  onClear?: () => void;
  /** 批量动作. */
  children?: ReactNode;
}

/**
 * 批量选择条: 选中后才出现, 悬浮在内容区底部居中, 不挤占列表高度 (DESIGN.md 第 6 节).
 *
 * 未选中时整条不渲染 —— 里面的动作本就全部禁用, 常驻只会占掉一行高度.
 */
export function SelectionBar({ count, hint, onClear, children }: SelectionBarProps) {
  const { t } = useTranslation("common");

  if (count === 0) {
    return null;
  }

  return (
    <div className={classes.bar} role="region" aria-label={t("batch.selected", { count })}>
      <span className={classes.count}>{t("batch.selected", { count })}</span>
      <div className={classes.actions}>{children}</div>
      {hint != null && hint !== "" && <Text className={classes.hint}>{hint}</Text>}
      {onClear != null && (
        <button
          type="button"
          className={classes.close}
          onClick={onClear}
          aria-label={t("batch.clear")}
        >
          <IconXFilled size={15} />
        </button>
      )}
    </div>
  );
}
