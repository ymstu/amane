import { PageHead } from "@/components/layout/page-head";
import { Box, Button, Drawer, Group } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { IconListFilled, IconRss, IconSettingsFilled } from "@tabler/icons-react";
import { IconRefresh } from "@/components/icons/solid";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, stripSearchParams } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { listFeedsOptions, listFeedsQueryKey } from "@/client/@tanstack/react-query.gen";
import { pollFeed } from "@/client/sdk.gen";
import type { FeedItemReadState, FeedItemState } from "@/client/types.gen";
import { ListDefaultActions } from "@/components/common/list-default-actions";
import { FeedReader } from "@/components/feeds/feed-reader";
import { FeedSidebar } from "@/components/feeds/feed-sidebar";
import { APP_SHELL_MAIN_HEIGHT } from "@/components/layout/app-shell-metrics";
import { extractErrorMessage } from "@/lib/api-error";
import { feedsSearchSchema } from "@/lib/feeds/browse";
import { sumFeedUnread, UNGROUPED_GROUP } from "@/lib/feeds/groups";
import { feedListDefaults } from "@/lib/nav-defaults";
import classes from "./feeds.index.module.css";

export const Route = createFileRoute("/feeds/")({
  validateSearch: feedsSearchSchema,
  search: { middlewares: [stripSearchParams({ page: 1, state: "active", read: "unread" })] },
  component: FeedsPage,
});

function FeedsPage() {
  const { t } = useTranslation(["feeds", "common"]);
  const navigate = Route.useNavigate();
  const search = Route.useSearch();
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery(listFeedsOptions());
  const feeds = data?.items ?? [];
  const [mobileNav, mobileNavHandlers] = useDisclosure(false);
  const [refreshingAll, setRefreshingAll] = useState(false);

  function patchSearch(
    patch: Partial<{
      feed: number | undefined;
      group: string | undefined;
      q: string | undefined;
      state: FeedItemState;
      read: FeedItemReadState;
      page: number;
      nodedupe: true | undefined;
    }>,
  ) {
    void navigate({ search: (prev) => ({ ...prev, ...patch }) });
  }

  /** 全部刷新: 逐个触发已启用的源, 单源失败不中断其余源. */
  async function refreshAll() {
    const targets = feeds.filter((feed) => feed.enabled);
    if (targets.length === 0 || refreshingAll) return;
    setRefreshingAll(true);
    let failed = 0;
    for (const feed of targets) {
      try {
        await pollFeed({ path: { feed_id: feed.id }, throwOnError: true });
      } catch (error) {
        failed += 1;
        notifications.show({
          message: extractErrorMessage(error, t("common:toast.operationFailed")),
          color: "red",
        });
      }
    }
    await queryClient.invalidateQueries({ queryKey: listFeedsQueryKey() });
    setRefreshingAll(false);
    if (failed === 0) {
      notifications.show({ message: t("common:toast.feedPolled"), color: "blue" });
    }
  }

  const sidebar = (
    <FeedSidebar
      feeds={feeds}
      feedId={search.feed}
      group={search.group}
      onSelectAll={() => patchSearch({ feed: undefined, group: undefined, page: 1 })}
      onSelectUngrouped={() => patchSearch({ feed: undefined, group: UNGROUPED_GROUP, page: 1 })}
      onSelectGroup={(path) => patchSearch({ feed: undefined, group: path, page: 1 })}
      onSelectFeed={(feed) => {
        mobileNavHandlers.close();
        patchSearch({ feed: feed.id, group: undefined, page: 1 });
      }}
    />
  );

  return (
    <Box
      className={classes.page}
      style={{
        height: APP_SHELL_MAIN_HEIGHT,
        // 高度钉在 Main 内容区; 窄屏 chrome 折行超出时改为页面内滚动, 避免内容溢出到内容区之外.
      }}
    >
      <PageHead
        group="browse"
        title={t("title")}
        count={t("pageCount", { sources: feeds.length, unread: sumFeedUnread(feeds) })}
        description={t("pageDescription")}
        actions={
          <Group gap="xs">
            <Button
              hiddenFrom="md"
              variant="default"
              size="sm"
              leftSection={<IconListFilled size={15} />}
              onClick={mobileNavHandlers.open}
            >
              {t("sidebar.title")}
            </Button>
            <ListDefaultActions update={{ key: "feeds", value: feedListDefaults(search) }} />
            <Button
              component={Link}
              to="/feeds/sources"
              variant="default"
              size="sm"
              leftSection={<IconSettingsFilled size={15} />}
            >
              {t("goToManage")}
            </Button>
            <Button
              size="sm"
              leftSection={<IconRefresh size={15} />}
              loading={refreshingAll}
              disabled={feeds.length === 0}
              onClick={() => void refreshAll()}
            >
              {t("refreshAll")}
            </Button>
          </Group>
        }
      />

      {!isLoading && feeds.length === 0 ? (
        <Box className={classes.empty} mt="md">
          <span className={classes.emptyIcon}>
            <IconRss size={18} />
          </span>
          <span className={classes.emptyTitle}>{t("empty")}</span>
          <span className={classes.emptyHint}>{t("emptyHint")}</span>
          <Button component={Link} to="/feeds/sources" size="sm" variant="default">
            {t("goToManage")}
          </Button>
        </Box>
      ) : (
        <Group align="stretch" gap="md" wrap="nowrap" className={classes.layout}>
          <Box className={classes.reader}>
            <FeedReader
              feeds={feeds}
              feedId={search.feed}
              group={search.group}
              q={search.q}
              state={search.state}
              read={search.read}
              page={search.page}
              dedupe={search.nodedupe == null}
              onQueryChange={(q) => patchSearch({ q, page: 1 })}
              onStateChange={(state) => patchSearch({ state, page: 1 })}
              onReadChange={(read) => patchSearch({ read, page: 1 })}
              onPageChange={(page) => patchSearch({ page })}
              onDedupeChange={(dedupe) => patchSearch({ nodedupe: dedupe ? undefined : true })}
              onOpenFeed={(feed) => patchSearch({ feed: feed.id, group: undefined, page: 1 })}
            />
          </Box>
          {/* 源清单在右侧: 主任务读新作, 源只是切换维度 (DESIGN.md 订阅屏). md 而非 sm: 768px 时导航栏同时展开, 会把阅读列压到 460px. */}
          <Box visibleFrom="md" className={classes.sidebar}>
            {sidebar}
          </Box>
        </Group>
      )}

      <Drawer
        opened={mobileNav}
        onClose={mobileNavHandlers.close}
        title={t("sidebar.title")}
        size="xs"
        hiddenFrom="md"
      >
        {sidebar}
      </Drawer>
    </Box>
  );
}
