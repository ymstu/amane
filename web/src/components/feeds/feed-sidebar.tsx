import { Box, ScrollArea } from "@mantine/core";

import {
  IconChevronDownFilled,
  IconChevronRightFilled,
  IconSettingsFilled,
} from "@/components/icons/solid";
import { useNavigate } from "@tanstack/react-router";
import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { FeedResponse } from "@/client/types.gen";
import { HintedActionIcon } from "@/components/common/hinted-action-icon";
import { formatRelativeTime } from "@/lib/format-relative-time";
import {
  ancestorGroupPaths,
  buildFeedTree,
  feedDisplayName,
  feedGroup,
  sumFeedUnread,
  type FeedFolderNode,
  type FeedTreeNode,
  UNGROUPED_GROUP,
} from "@/lib/feeds/groups";
import classes from "./feed-sidebar.module.css";

export type FeedSelection =
  | { kind: "all" }
  | { kind: "ungrouped" }
  | { kind: "group"; path: string }
  | { kind: "feed"; id: number };

function selectionOf(feedId: number | undefined, group: string | undefined): FeedSelection {
  if (feedId != null) {
    return { kind: "feed", id: feedId };
  }
  if (group === UNGROUPED_GROUP) {
    return { kind: "ungrouped" };
  }
  if (group != null && group !== "") {
    return { kind: "group", path: group };
  }
  return { kind: "all" };
}

function isSelected(selection: FeedSelection, candidate: FeedSelection): boolean {
  if (selection.kind !== candidate.kind) {
    return false;
  }
  if (selection.kind === "feed" && candidate.kind === "feed") {
    return selection.id === candidate.id;
  }
  if (selection.kind === "group" && candidate.kind === "group") {
    return selection.path === candidate.path;
  }
  return true;
}

function pathsToReveal(kind: FeedSelection["kind"], selectedPath: string): readonly string[] {
  const ancestors = ancestorGroupPaths(selectedPath);
  return kind === "feed" ? ancestors : ancestors.slice(0, -1);
}

function SidebarRow({
  active,
  depth = 0,
  onClick,
  children,
}: {
  active: boolean;
  depth?: number;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={classes.row}
      data-active={active || undefined}
      style={depth > 0 ? { paddingLeft: 16 + depth * 12 } : undefined}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function Count({ value }: { value: number }) {
  if (value <= 0) {
    return null;
  }
  return <span className={classes.rowCount}>{value}</span>;
}

function FeedRow({
  feed,
  depth,
  selection,
  onSelectFeed,
}: {
  feed: FeedResponse;
  depth: number;
  selection: FeedSelection;
  onSelectFeed: (feed: FeedResponse) => void;
}) {
  return (
    <SidebarRow
      active={isSelected(selection, { kind: "feed", id: feed.id })}
      depth={depth}
      onClick={() => onSelectFeed(feed)}
    >
      <span className={classes.dot} data-on={feed.enabled} />
      <span className={classes.rowName}>{feedDisplayName(feed)}</span>
      <Count value={feed.unread_count ?? 0} />
    </SidebarRow>
  );
}

function FolderRow({
  node,
  depth,
  selection,
  opened,
  onToggle,
  onSelectGroup,
  onSelectFeed,
}: {
  node: FeedFolderNode;
  depth: number;
  selection: FeedSelection;
  opened: ReadonlySet<string>;
  onToggle: (path: string) => void;
  onSelectGroup: (path: string) => void;
  onSelectFeed: (feed: FeedResponse) => void;
}) {
  const expanded = opened.has(node.path);
  const selected = isSelected(selection, { kind: "group", path: node.path });
  return (
    <>
      <SidebarRow
        active={selected}
        depth={depth}
        onClick={() => {
          if (!selected) {
            onSelectGroup(node.path);
            if (!expanded) {
              onToggle(node.path);
            }
            return;
          }
          onToggle(node.path);
        }}
      >
        <span className={classes.chevron}>
          {expanded ? <IconChevronDownFilled size={13} /> : <IconChevronRightFilled size={13} />}
        </span>
        <span className={classes.rowName}>{node.name}</span>
        <Count value={node.unreadCount} />
      </SidebarRow>
      {expanded
        ? node.children.map((child) => (
            <TreeNode
              key={child.kind === "folder" ? child.path : `feed-${child.feed.id}`}
              node={child}
              depth={depth + 1}
              selection={selection}
              opened={opened}
              onToggle={onToggle}
              onSelectGroup={onSelectGroup}
              onSelectFeed={onSelectFeed}
            />
          ))
        : null}
    </>
  );
}

function TreeNode({
  node,
  depth,
  selection,
  opened,
  onToggle,
  onSelectGroup,
  onSelectFeed,
}: {
  node: FeedTreeNode;
  depth: number;
  selection: FeedSelection;
  opened: ReadonlySet<string>;
  onToggle: (path: string) => void;
  onSelectGroup: (path: string) => void;
  onSelectFeed: (feed: FeedResponse) => void;
}) {
  if (node.kind === "folder") {
    return (
      <FolderRow
        node={node}
        depth={depth}
        selection={selection}
        opened={opened}
        onToggle={onToggle}
        onSelectGroup={onSelectGroup}
        onSelectFeed={onSelectFeed}
      />
    );
  }
  return (
    <FeedRow feed={node.feed} depth={depth} selection={selection} onSelectFeed={onSelectFeed} />
  );
}

export function FeedSidebar({
  feeds,
  feedId,
  group,
  onSelectAll,
  onSelectUngrouped,
  onSelectGroup,
  onSelectFeed,
}: {
  feeds: readonly FeedResponse[];
  feedId: number | undefined;
  group: string | undefined;
  onSelectAll: () => void;
  onSelectUngrouped: () => void;
  onSelectGroup: (path: string) => void;
  onSelectFeed: (feed: FeedResponse) => void;
}) {
  const { t, i18n } = useTranslation(["feeds", "common"]);
  const navigate = useNavigate();
  const selection = selectionOf(feedId, group);
  const tree = useMemo(() => buildFeedTree(feeds), [feeds]);

  const selectedPath =
    selection.kind === "group"
      ? selection.path
      : selection.kind === "feed"
        ? feedGroup(feeds.find((feed) => feed.id === selection.id) ?? { group: "" })
        : "";

  const [opened, setOpened] = useState<Set<string>>(
    () => new Set(pathsToReveal(selection.kind, selectedPath)),
  );
  const revealKey = `${selection.kind}:${selectedPath}`;
  const [prevRevealKey, setPrevRevealKey] = useState(revealKey);
  if (revealKey !== prevRevealKey) {
    setPrevRevealKey(revealKey);
    const reveal = pathsToReveal(selection.kind, selectedPath);
    if (!reveal.every((path) => opened.has(path))) {
      const next = new Set(opened);
      for (const path of reveal) {
        next.add(path);
      }
      setOpened(next);
    }
  }

  function toggle(path: string) {
    setOpened((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  }

  const autoCount = feeds.filter((feed) => feed.auto_enqueue).length;
  const disabledCount = feeds.filter((feed) => !feed.enabled).length;
  const lastEnqueued = feeds.reduce((sum, feed) => sum + (feed.last_enqueued ?? 0), 0);
  const lastFetchedAt = feeds.reduce<string | null>((latest, feed) => {
    if (feed.last_fetched_at == null) {
      return latest;
    }
    if (latest == null) {
      return feed.last_fetched_at;
    }
    return Date.parse(feed.last_fetched_at) > Date.parse(latest) ? feed.last_fetched_at : latest;
  }, null);

  return (
    <Box className={classes.root}>
      <section className={classes.card}>
        <div className={classes.cardHead}>
          <span className={classes.cardTitle}>{t("manageTitle")}</span>
          <HintedActionIcon
            label={t("goToManage")}
            variant="subtle"
            size="sm"
            color="gray"
            onClick={() => void navigate({ to: "/feeds/sources" })}
          >
            <IconSettingsFilled size={15} />
          </HintedActionIcon>
        </div>
        <ScrollArea className={classes.nav} offsetScrollbars type="hover">
          <SidebarRow active={selection.kind === "all"} onClick={onSelectAll}>
            <span className={classes.rowName}>{t("sidebar.all")}</span>
            <Count value={sumFeedUnread(feeds)} />
          </SidebarRow>
          {tree.ungrouped.length > 0 && (
            <>
              <SidebarRow active={selection.kind === "ungrouped"} onClick={onSelectUngrouped}>
                <span className={classes.chevron}>
                  <IconChevronDownFilled size={13} />
                </span>
                <span className={classes.rowName}>{t("sidebar.ungrouped")}</span>
                <Count value={sumFeedUnread(tree.ungrouped)} />
              </SidebarRow>
              {tree.ungrouped.map((feed) => (
                <FeedRow
                  key={feed.id}
                  feed={feed}
                  depth={1}
                  selection={selection}
                  onSelectFeed={onSelectFeed}
                />
              ))}
            </>
          )}
          {tree.folders.map((folder) => (
            <TreeNode
              key={folder.path}
              node={folder}
              depth={0}
              selection={selection}
              opened={opened}
              onToggle={toggle}
              onSelectGroup={onSelectGroup}
              onSelectFeed={onSelectFeed}
            />
          ))}
        </ScrollArea>
      </section>

      {feeds.length > 0 && (
        <section className={classes.card}>
          <div className={classes.cardHead}>
            <span className={classes.cardTitle}>{t("sidebar.rules")}</span>
          </div>
          <div className={classes.cardPad}>
            <div className={classes.kv}>
              <span>{t("sidebar.autoEnqueue")}</span>
              <span className={classes.kvValue}>
                {t("sidebar.autoSources", { count: autoCount })}
              </span>
            </div>
            <div className={classes.kv}>
              <span>{t("sidebar.disabled")}</span>
              <span className={classes.kvValue}>
                {t("sidebar.sourceCount", { count: disabledCount })}
              </span>
            </div>
            <div className={classes.kv}>
              <span>{t("sidebar.lastFetch")}</span>
              <span className={classes.kvValue}>
                {lastFetchedAt == null
                  ? t("sidebar.never")
                  : formatRelativeTime(lastFetchedAt, i18n.language, t("reader.justNow"))}
              </span>
            </div>
            <div className={classes.kv}>
              <span>{t("sidebar.lastEnqueued")}</span>
              <span className={classes.kvValue}>
                {t("sidebar.itemCount", { count: lastEnqueued })}
              </span>
            </div>
          </div>
        </section>
      )}
    </Box>
  );
}
