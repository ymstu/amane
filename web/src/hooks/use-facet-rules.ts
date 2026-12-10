import { notifications } from "@mantine/notifications";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  batchDeleteFacetRulesMutation,
  listFacetRulesQueryKey,
} from "@/client/@tanstack/react-query.gen";
import type { FacetKind } from "@/client/types.gen";
import { extractErrorMessage } from "@/lib/api-error";

export interface FacetRulesActions {
  /** 规则只有批量入口: 单行撤销传单元素数组. */
  deleteRules: (ruleIds: number[]) => void;
  deleteRulePending: boolean;
  /** 删除成功后自增; 规则弹窗据此清空勾选 (失败时保留, 用户不必重挑). */
  rulesDeletedTick: number;
}

/**
 * 爬取侧分类规则的删除动作.
 *
 * 与分类实体本身的 rename / merge / delete 分开: 规则入口渲染在页头, 实体动作在表体行与批量条,
 * 两者处在不同组件里. 规则删除自带 loading, 不进列表的 busy —— 否则背景列表的批量按钮会一起转圈.
 */
export function useFacetRulesActions(kind: FacetKind): FacetRulesActions {
  const { t } = useTranslation(["metadata", "common"]);
  const queryClient = useQueryClient();
  const [rulesDeletedTick, setRulesDeletedTick] = useState(0);

  const deleteRuleMutation = useMutation({
    ...batchDeleteFacetRulesMutation(),
    onSuccess: (res) => {
      if (res.deleted > 0) {
        notifications.show({ message: t("common:toast.facetRuleDeleted"), color: "blue" });
      }
      if (res.missing > 0) {
        notifications.show({
          message: t("manage.batchDeleteMissing", { count: res.missing }),
          color: "yellow",
        });
      }
      setRulesDeletedTick((v) => v + 1);
      void queryClient.invalidateQueries({ queryKey: listFacetRulesQueryKey({ path: { kind } }) });
    },
    onError: (err) =>
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      }),
  });

  return {
    deleteRules: (ruleIds) =>
      deleteRuleMutation.mutate({ path: { kind }, body: { rule_ids: ruleIds } }),
    deleteRulePending: deleteRuleMutation.isPending,
    rulesDeletedTick,
  };
}
