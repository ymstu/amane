import { PageHead } from "@/components/layout/page-head";
import { Box, Button, Drawer, Group } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconList, IconRss } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, stripSearchParams } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { listFeedsOptions } from "@/client/@tanstack/react-query.gen";
import type { FeedItemReadState, FeedItemState } from "@/client/types.gen";
import { ListDefaultActions } from "@/components/common/list-default-actions";
import { FeedReader } from "@/components/feeds/feed-reader";
import { FeedSidebar } from "@/components/feeds/feed-sidebar";
import { APP_SHELL_MAIN_HEIGHT } from "@/components/layout/app-shell-metrics";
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
  const { data, isLoading } = useQuery(listFeedsOptions());
  const feeds = data?.items ?? [];
  const [mobileNav, mobileNavHandlers] = useDisclosure(false);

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
          <Group gap="sm" wrap="nowrap">
            <Button
              hiddenFrom="md"
              variant="default"
              size="sm"
              leftSection={<IconList size={16} />}
              onClick={mobileNavHandlers.open}
            >
              {t("sidebar.title")}
            </Button>
            <ListDefaultActions update={{ key: "feeds", value: feedListDefaults(search) }} />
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
          <Button component={Link} to="/feeds/sources" size="sm">
            {t("goToManage")}
          </Button>
        </Box>
      ) : (
        <Group align="stretch" gap={0} wrap="nowrap" className={classes.layout}>
          {/* md 而非 sm: 768px 时导航栏同时展开, 260px 侧栏会把阅读列压到 460px. */}
          <Box visibleFrom="md" className={classes.sidebar}>
            {sidebar}
          </Box>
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
