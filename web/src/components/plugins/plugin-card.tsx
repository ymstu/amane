import { Card, Group, Stack, Switch } from "@mantine/core";
import { IconTrashFilled } from "@tabler/icons-react";
import { IconPuzzleFilled, IconSettingsFilled } from "@/components/icons/solid";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { PluginResponse } from "@/client/types.gen";
import { HintedActionIcon } from "@/components/common/hinted-action-icon";
import { PluginSettingsDialog } from "@/components/plugins/plugin-settings-dialog";
import { hasConfigurableFields, resolvePluginSchema } from "@/components/plugins/plugin-schema";
import { useUninstallPlugin, useUpdatePlugin } from "@/hooks/use-plugins";
import { confirm } from "@/lib/confirm";
import classes from "./plugin-card.module.css";

/** 图标底色只区分能力类别, 不承载状态含义. */
function iconClass(capability: string | undefined): string {
  switch (capability) {
    case "playback":
      return classes.iconViolet;
    case "actor_profile":
      return classes.iconGold;
    case "actor_image":
      return classes.iconGreen;
    default:
      return classes.iconBlue;
  }
}

/**
 * 一个插件一张卡片, 能力以标签铺开. 只有声明了可渲染字段的插件才出现设置入口 —
 * 空配置弹窗没有可操作内容.
 */
export function PluginCard({ plugin }: { plugin: PluginResponse }) {
  const { t } = useTranslation(["plugins", "common"]);
  const mutation = useUpdatePlugin();
  const uninstall = useUninstallPlugin();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const schema = resolvePluginSchema(plugin.config_schema);
  const config = plugin.config.config ?? {};
  const enabled = plugin.config.enabled ?? true;
  const pending = mutation.isPending || uninstall.isPending;
  const configurable = hasConfigurableFields(schema);
  const capabilities = plugin.descriptor.capabilities ?? [];
  const identity = plugin.path ?? plugin.descriptor.id;

  const update = (
    nextConfig: Record<string, unknown>,
    options?: { enabled?: boolean; onSuccess?: () => void },
  ) => {
    mutation.mutate(
      {
        path: { plugin_id: plugin.descriptor.id },
        body: { enabled: options?.enabled ?? enabled, config: nextConfig },
      },
      { onSuccess: options?.onSuccess },
    );
  };

  const handleUninstall = async () => {
    const ok = await confirm({
      title: t("uninstall"),
      message: t("uninstallConfirm", {
        name: plugin.descriptor.name,
        id: plugin.descriptor.id,
      }),
      confirmLabel: t("common:actions.delete"),
    });
    if (!ok) return;
    uninstall.mutate({ path: { plugin_id: plugin.descriptor.id } });
  };

  return (
    <Card withBorder radius="lg" padding="md" className={classes.card}>
      <Stack gap={0} h="100%">
        <div className={classes.head}>
          <span className={`${classes.icon} ${iconClass(capabilities[0])}`}>
            <IconPuzzleFilled size={17} />
          </span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className={classes.title}>
              <span className={classes.name} title={plugin.descriptor.name}>
                {plugin.descriptor.name}
              </span>
              {plugin.descriptor.version ? (
                <span className={classes.version}>v{plugin.descriptor.version}</span>
              ) : null}
            </div>
            <div className={classes.kind}>
              {capabilities.length > 0 ? (
                capabilities.map((capability) => (
                  <span key={capability} className={classes.tag}>
                    {t(`capabilities.${capability}`, { defaultValue: capability })}
                  </span>
                ))
              ) : (
                <span className={classes.tag}>{t("card.noCapabilities")}</span>
              )}
            </div>
          </div>
          <Switch
            size="sm"
            checked={enabled}
            onChange={(event) => update(config, { enabled: event.currentTarget.checked })}
            disabled={pending}
            aria-label={t("enabled")}
          />
        </div>

        <div className={classes.identity} title={identity}>
          {identity}
        </div>

        <div className={classes.foot}>
          <span className={classes.footMeta}>
            {enabled ? t("card.enabled") : t("card.disabled")}
          </span>
          <Group gap={4} justify="flex-end" ml="auto" wrap="nowrap">
            {configurable ? (
              <HintedActionIcon
                variant="subtle"
                size="sm"
                onClick={() => setSettingsOpen(true)}
                label={t("settings")}
              >
                <IconSettingsFilled size={16} />
              </HintedActionIcon>
            ) : null}
            <HintedActionIcon
              variant="subtle"
              color="red"
              size="sm"
              onClick={() => void handleUninstall()}
              label={t("uninstall")}
              disabled={pending}
            >
              <IconTrashFilled size={16} />
            </HintedActionIcon>
          </Group>
        </div>
      </Stack>

      {/* 关闭时卸载: 表单状态与初值随列表数据一并重建, 再次打开看到的是保存后的配置. */}
      {settingsOpen ? (
        <PluginSettingsDialog
          plugin={plugin}
          schema={schema}
          opened={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          onSave={(nextConfig) => update(nextConfig, { onSuccess: () => setSettingsOpen(false) })}
          saving={pending}
        />
      ) : null}
    </Card>
  );
}
