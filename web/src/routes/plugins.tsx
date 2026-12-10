import { PageHead } from "@/components/layout/page-head";
import {
  Alert,
  Anchor,
  Button,
  Center,
  FileButton,
  Group,
  Loader,
  Modal,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import {
  IconAlertCircleFilled,
  IconDownloadFilled,
  IconPuzzleFilled,
  IconReload,
  IconSearchFilled,
  IconUpload,
} from "@tabler/icons-react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PluginResponse } from "@/client/types.gen";
import { HintedActionIcon } from "@/components/common/hinted-action-icon";
import { PathPicker } from "@/components/path-picker";
import { PluginCard } from "@/components/plugins/plugin-card";
import { DraggableChips } from "@/components/schema-form/fields/draggable-chips";
import { useInstallPlugin, usePlugins, useReloadPlugins } from "@/hooks/use-plugins";
import { useNarrowViewport } from "@/hooks/use-narrow-viewport";
import { orderPlaybackSources } from "@/lib/media/source-order";
import { useUIStore } from "@/stores/ui";
import classes from "./plugins.module.css";

export const Route = createFileRoute("/plugins")({
  component: PluginsPage,
});

/** 列数随容器宽度调整; 不按能力分区 — 同一插件可同时提供多项能力. */
const PLUGIN_GRID_COLS = { base: 1, sm: 2, md: 3 } as const;

/** 插件页信息量小于片库类页面, 宽屏下限制内容宽度并居中. */
const PAGE_MAX_WIDTH = 1120;

type PluginFilter = "all" | "enabled" | "disabled";

function PluginsPage() {
  const { t } = useTranslation(["plugins", "common"]);
  const query = usePlugins();
  const plugins = query.data?.items ?? [];
  const failures = query.data?.failures ?? [];
  const reload = useReloadPlugins();
  const [filter, setFilter] = useState<PluginFilter>("all");
  const [searchInput, setSearchInput] = useState("");
  const [installOpen, setInstallOpen] = useState(false);

  const enabledCount = plugins.filter((plugin) => plugin.config.enabled ?? true).length;
  const needle = searchInput.trim().toLowerCase();
  const visiblePlugins = plugins.filter((plugin) => {
    if (filter === "enabled" && !(plugin.config.enabled ?? true)) return false;
    if (filter === "disabled" && (plugin.config.enabled ?? true)) return false;
    if (needle === "") return true;
    const haystack = [
      plugin.descriptor.name,
      plugin.descriptor.id,
      ...(plugin.descriptor.capabilities ?? []),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(needle);
  });

  const filters: { value: PluginFilter; label: string; count: number }[] = [
    { value: "all", label: t("filters.all"), count: plugins.length },
    { value: "enabled", label: t("filters.enabled"), count: enabledCount },
    { value: "disabled", label: t("filters.disabled"), count: plugins.length - enabledCount },
  ];

  return (
    <Stack gap="lg" maw={PAGE_MAX_WIDTH} mx="auto" w="100%">
      <PageHead
        group="manage"
        title={t("title")}
        count={t("headCount", { count: plugins.length, enabled: enabledCount })}
        description={
          <>
            {t("routeHint")}{" "}
            <Link to="/settings" search={{ section: "scraping" }}>
              <Anchor component="span" size="sm">
                {t("routeLink")}
              </Anchor>
            </Link>
          </>
        }
        actions={
          <Group gap="sm">
            <Button
              variant="default"
              leftSection={<IconReload size={16} />}
              loading={reload.isPending}
              onClick={() => reload.mutate({})}
            >
              {t("reload")}
            </Button>
            <Button
              variant={plugins.length === 0 ? "default" : "filled"}
              leftSection={<IconDownloadFilled size={16} />}
              onClick={() => setInstallOpen(true)}
            >
              {t("install")}
            </Button>
          </Group>
        }
      />

      {!query.isLoading && plugins.length > 0 ? (
        <div className={classes.toolbar}>
          <TextInput
            className={classes.search}
            value={searchInput}
            onChange={(event) => setSearchInput(event.currentTarget.value)}
            placeholder={t("searchPlaceholder")}
            leftSection={<IconSearchFilled size={15} />}
            aria-label={t("searchPlaceholder")}
          />
          {filters.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={filter === item.value}
              className={
                filter === item.value ? `${classes.chip} ${classes.chipActive}` : classes.chip
              }
              onClick={() => setFilter(item.value)}
            >
              {item.label}
              <span className={classes.chipCount}>{item.count}</span>
            </button>
          ))}
        </div>
      ) : null}

      {query.isLoading ? (
        <Center py="xl">
          <Loader size="sm" />
        </Center>
      ) : null}
      {query.error ? (
        <Alert icon={<IconAlertCircleFilled size={18} />} color="red" variant="light">
          {t("loadError")}
        </Alert>
      ) : null}
      {failures.map((failure) => (
        <Alert key={`${failure.name}:${failure.value}`} color="red" variant="light">
          <Text size="sm" fw={600}>
            {failure.name}
          </Text>
          <Text size="sm">{failure.error}</Text>
        </Alert>
      ))}
      {!query.isLoading && !query.error && plugins.length === 0 ? (
        <div className={classes.empty}>
          <IconPuzzleFilled size={30} stroke={1} className={classes.emptyIcon} />
          <p className={classes.emptyText}>{t("empty")}</p>
          <Button
            leftSection={<IconDownloadFilled size={16} />}
            onClick={() => setInstallOpen(true)}
          >
            {t("install")}
          </Button>
        </div>
      ) : null}
      {!query.isLoading && !query.error && plugins.length > 0 ? (
        <>
          {visiblePlugins.length === 0 ? (
            <p className={classes.filteredEmpty}>{t("emptyFiltered")}</p>
          ) : (
            <SimpleGrid cols={PLUGIN_GRID_COLS} spacing="md">
              {visiblePlugins.map((plugin) => (
                <PluginCard key={plugin.descriptor.id} plugin={plugin} />
              ))}
            </SimpleGrid>
          )}
          <PlaybackOrderSection plugins={plugins} />
        </>
      ) : null}

      <PluginInstallDialog opened={installOpen} onClose={() => setInstallOpen(false)} />
    </Stack>
  );
}

/**
 * 播放源的用户顺序, 决定详情页面板列出与默认探测的先后.
 *
 * 只列已启用的播放源, 与后端 `PlaybackFactory.playback_source_ids` 同判据, 因此这里排的正是详情页
 * 会列出的那些. 拖动结果写入 UI store (仅本浏览器); 刮削源与混合能力插件的刮削面都不参与, 卡片
 * 位置也不随这里的顺序变化.
 */
function PlaybackOrderSection({ plugins }: { plugins: PluginResponse[] }) {
  const { t } = useTranslation("plugins");
  const order = useUIStore((state) => state.playbackSourceOrder);
  const setOrder = useUIStore((state) => state.setPlaybackSourceOrder);
  // 触屏设备无法执行 HTML5 拖拽, 窄屏改由上移 / 下移按钮调整来源顺序.
  const narrow = useNarrowViewport();
  const playbackPlugins = plugins.filter(
    (plugin) =>
      (plugin.config.enabled ?? true) &&
      (plugin.descriptor.capabilities ?? []).includes("playback"),
  );

  const handleChange = useCallback(
    (reordered: PluginResponse[]) => {
      setOrder(reordered.map((plugin) => plugin.descriptor.id));
    },
    [setOrder],
  );

  if (playbackPlugins.length < 2) {
    return null;
  }

  return (
    <Paper withBorder p="md" radius="lg" className={classes.panel}>
      <Stack gap="xs">
        <Text fw={600} size="sm">
          {t("playbackOrder")}
        </Text>
        <DraggableChips
          items={orderPlaybackSources(playbackPlugins, order, (plugin) => plugin.descriptor.id)}
          getKey={(plugin) => plugin.descriptor.id}
          getLabel={(plugin) => plugin.descriptor.name}
          onChange={handleChange}
          onMove={narrow ? handleChange : undefined}
        />
      </Stack>
    </Paper>
  );
}

function PluginInstallDialog({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const { t } = useTranslation(["plugins", "common"]);
  const resetRef = useRef<() => void>(null);
  const [path, setPath] = useState("");
  const install = useInstallPlugin();

  const submitPath = () => {
    const spec = path.trim();
    if (!spec) return;
    install.mutate(
      { body: { path: spec } },
      {
        onSuccess: () => {
          setPath("");
          onClose();
        },
      },
    );
  };

  const submitZip = (file: File | null) => {
    resetRef.current?.();
    if (file == null) return;
    install.mutate({ body: { file } }, { onSuccess: onClose });
  };

  return (
    <Modal opened={opened} onClose={onClose} title={t("install")} size="lg" centered>
      <Stack gap="sm">
        <PathPicker
          label={t("installSource")}
          value={path}
          onChange={setPath}
          pathType="mixed"
          placeholder={t("installPlaceholder")}
          disabled={install.isPending}
        />
        <Text size="xs" c="dimmed">
          {t("installHint")}
        </Text>
        <Group justify="space-between">
          <FileButton resetRef={resetRef} onChange={submitZip} accept=".zip,application/zip">
            {(props) => (
              <HintedActionIcon
                {...props}
                variant="default"
                size="lg"
                label={t("pickZip")}
                disabled={install.isPending}
              >
                <IconUpload size={16} />
              </HintedActionIcon>
            )}
          </FileButton>
          <Group gap="xs">
            <Button variant="default" onClick={onClose}>
              {t("common:actions.cancel")}
            </Button>
            <Button
              onClick={submitPath}
              loading={install.isPending}
              disabled={install.isPending || path.trim() === ""}
            >
              {t("installSubmit")}
            </Button>
          </Group>
        </Group>
      </Stack>
    </Modal>
  );
}
