import { notifications } from "@mantine/notifications";
import { IconPinFilled } from "@tabler/icons-react";
import { IconPinnedOff } from "@/components/icons/solid";
import { useTranslation } from "react-i18next";
import { HintedActionIcon } from "@/components/common/hinted-action-icon";
import type { NavListDefaultsUpdate } from "@/lib/nav-defaults";
import { useUIStore } from "@/stores/ui";

/**
 * 把当前列表参数写入侧栏条目的默认, 或清除它.
 *
 * 默认只在从侧栏进入时注入 URL (见 `lib/nav-defaults.ts`), 因此这里只负责存取, 不修改当前地址.
 * 不用浮层菜单: 窄屏的底部面板会在浮层交互后关闭 (见 `docs/dev/frontend.md`).
 * `update` 由页面按自己的 search schema 构造, 键与值不可错配.
 *
 * 图标按钮: 它是低频的视图偏好, 不该与页面主行动抢同一行的视觉重量.
 */
export function ListDefaultActions({ update }: { update: NavListDefaultsUpdate }) {
  const { t } = useTranslation("common");
  const stored = useUIStore((state) => state.listDefaults[update.key]);
  const setListDefault = useUIStore((state) => state.setListDefault);
  const clearListDefault = useUIStore((state) => state.clearListDefault);

  if (stored != null) {
    return (
      <HintedActionIcon
        label={t("defaults.clear")}
        variant="light"
        size={36}
        onClick={() => {
          clearListDefault(update.key);
          notifications.show({ message: t("defaults.cleared") });
        }}
      >
        <IconPinnedOff size={16} />
      </HintedActionIcon>
    );
  }

  return (
    <HintedActionIcon
      label={t("defaults.set")}
      variant="default"
      size={36}
      onClick={() => {
        setListDefault(update);
        notifications.show({ color: "green", message: t("defaults.saved") });
      }}
    >
      <IconPinFilled size={16} />
    </HintedActionIcon>
  );
}
