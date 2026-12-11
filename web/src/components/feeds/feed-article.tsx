import { Anchor, Box, Button, Checkbox, Menu, Text } from "@mantine/core";
import {
  IconArchiveFilled,
  IconMailFilled,
  IconMailOpenedFilled,
  IconTrashFilled,
} from "@tabler/icons-react";
import {
  IconArchiveOff,
  IconRefresh,
  IconChevronDownFilled,
  IconChevronRightFilled,
  IconDotsFilled,
  IconExternalLinkFilled,
} from "@/components/icons/solid";
import { Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { FeedItemResponse, FeedResponse } from "@/client/types.gen";
import { HintedActionIcon } from "@/components/common/hinted-action-icon";
import { useNarrowViewport } from "@/hooks/use-narrow-viewport";
import { formatRelativeTime } from "@/lib/format-relative-time";
import { feedDisplayName } from "@/lib/feeds/groups";
import { sanitizeFeedHtml } from "@/lib/feeds/html";
import { proxyImageUrl } from "@/lib/utils";
import classes from "./feed-article.module.css";
import { FeedHtml } from "./feed-html";

/** 标题常以番号开头, 与左侧番号列重复; 展示时去掉开头的番号与分隔符. */
function titleWithoutNumber(
  title: string | null | undefined,
  number: string | null,
): string | null {
  const text = title?.trim() ?? "";
  if (text === "") {
    return null;
  }
  if (number == null) {
    return text;
  }
  const escaped = number.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const stripped = text.replace(new RegExp(`^\\s*${escaped}\\s*[-–—_:：|]?\\s*`, "i"), "").trim();
  return stripped === "" ? text : stripped;
}

function itemNumber(item: FeedItemResponse): string | null {
  if (item.number == null || item.number === "") {
    return null;
  }
  return item.number;
}

/** 正文里的首张图片作为缩略; 没有图片时由 CSS 渐变占位, 不伪造海报. */
function feedItemImage(html: string | null | undefined): string | undefined {
  if (html == null || html === "") {
    return undefined;
  }
  const doc = new DOMParser().parseFromString(sanitizeFeedHtml(html), "text/html");
  const src = doc.querySelector("img")?.getAttribute("src");
  if (src == null || !/^(https?:|data:)/i.test(src)) {
    return undefined;
  }
  return proxyImageUrl(src);
}

function localDateText(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function FeedArticle({
  item,
  feed,
  expanded,
  selected,
  duplicateCount,
  showFeedName,
  busy,
  onToggleExpand,
  onToggleSelect,
  onScrape,
  onIgnore,
  onUnignore,
  onMarkRead,
  onMarkUnread,
  onDelete,
  onOpenFeed,
}: {
  item: FeedItemResponse;
  feed: FeedResponse | undefined;
  expanded: boolean;
  selected: boolean;
  duplicateCount: number;
  showFeedName: boolean;
  busy: boolean;
  onToggleExpand: () => void;
  onToggleSelect: () => void;
  onScrape: () => void;
  onIgnore: () => void;
  onUnignore: () => void;
  onMarkRead: () => void;
  onMarkUnread: () => void;
  onDelete: () => void;
  onOpenFeed: (feed: FeedResponse) => void;
}) {
  const { t, i18n } = useTranslation(["feeds", "common"]);
  const narrowViewport = useNarrowViewport("md");
  const number = itemNumber(item);
  const displayTitle = titleWithoutNumber(item.title, number);
  const thumbImage = useMemo(() => feedItemImage(item.description), [item.description]);
  const inLibrary = item.metadata_id != null;
  const unread = item.read_at == null;
  const stamp = item.published_at ?? item.created_at;
  const dateText = localDateText(stamp);
  const relative = formatRelativeTime(stamp, i18n.language, t("reader.justNow"));

  const menu = (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        {/* 行本身是展开热区, 菜单目标必须拦住冒泡. */}
        <HintedActionIcon
          variant="subtle"
          size="sm"
          disabled={busy}
          label={t("reader.itemActions")}
          onClick={(event) => event.stopPropagation()}
        >
          <IconDotsFilled size={16} />
        </HintedActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item
          leftSection={unread ? <IconMailOpenedFilled size={14} /> : <IconMailFilled size={14} />}
          onClick={unread ? onMarkRead : onMarkUnread}
        >
          {unread ? t("actions.markRead") : t("actions.markUnread")}
        </Menu.Item>
        <Menu.Item
          leftSection={
            item.ignored_at == null ? <IconArchiveFilled size={14} /> : <IconArchiveOff size={14} />
          }
          onClick={item.ignored_at == null ? onIgnore : onUnignore}
        >
          {item.ignored_at == null ? t("actions.ignore") : t("actions.unignore")}
        </Menu.Item>
        {item.link != null && item.link !== "" && (
          <Menu.Item
            leftSection={<IconExternalLinkFilled size={14} />}
            component="a"
            href={item.link}
            target="_blank"
            rel="noreferrer"
            onClick={(event) => event.stopPropagation()}
          >
            {t("reader.openLink")}
          </Menu.Item>
        )}
        <Menu.Divider />
        <Menu.Item color="red" leftSection={<IconTrashFilled size={14} />} onClick={onDelete}>
          {t("common:actions.delete")}
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );

  const thumbStyle =
    thumbImage == null
      ? undefined
      : {
          backgroundImage: `url("${thumbImage}"), radial-gradient(120% 90% at 30% 0%, rgba(79, 141, 255, 0.28), transparent 60%), linear-gradient(160deg, #23232a 0%, #141417 100%)`,
        };

  return (
    <Box
      className={classes.row}
      data-unread={unread ? "true" : undefined}
      data-selected={selected ? "true" : undefined}
      data-expanded={expanded ? "true" : undefined}
    >
      <div className={classes.grid}>
        <Checkbox
          className={classes.check}
          size="xs"
          checked={selected}
          disabled={busy}
          onClick={(event) => event.stopPropagation()}
          onChange={onToggleSelect}
          aria-label={item.title || item.item_key}
        />

        <div className={classes.thumb} style={thumbStyle} aria-hidden="true" />

        <div className={classes.main} onClick={onToggleExpand}>
          <div className={classes.numberRow}>
            <Box c="dimmed" style={{ display: "flex", flex: "none" }}>
              {expanded ? (
                <IconChevronDownFilled size={14} />
              ) : (
                <IconChevronRightFilled size={14} />
              )}
            </Box>
            {number == null ? (
              <Text className={classes.noNumber}>{t("labels.noNumber")}</Text>
            ) : inLibrary && item.metadata_id != null ? (
              <Link
                to="/meta/$metadataId"
                params={{ metadataId: String(item.metadata_id) }}
                className={classes.number}
                data-link="true"
                onClick={(event) => event.stopPropagation()}
              >
                {number}
              </Link>
            ) : (
              <span className={classes.number}>{number}</span>
            )}
            {item.ignored_at != null && (
              <span className={classes.tag} data-tone="gray">
                {t("labels.ignored")}
              </span>
            )}
            {duplicateCount > 0 && (
              <span className={classes.tag}>
                {t("reader.duplicates", { count: duplicateCount })}
              </span>
            )}
          </div>
          <Text className={classes.title} lineClamp={expanded ? undefined : 1}>
            {displayTitle ?? item.item_key}
          </Text>
          <span className={classes.mobileMeta}>
            {showFeedName && feed != null ? `${feedDisplayName(feed)} · ` : ""}
            {dateText} · {relative}
          </span>
        </div>

        <div className={classes.date}>{dateText}</div>

        <div className={classes.source}>
          {showFeedName && feed != null ? (
            <Anchor
              component="button"
              type="button"
              className={classes.sourceName}
              onClick={(event) => {
                event.stopPropagation();
                onOpenFeed(feed);
              }}
            >
              {feedDisplayName(feed)}
            </Anchor>
          ) : (
            <span className={classes.sourceName}>{feed != null ? feedDisplayName(feed) : "—"}</span>
          )}
          <span className={classes.sourceTime}>{relative}</span>
        </div>

        <div className={classes.status}>
          {number != null && (
            <span className={classes.tag} data-tone={inLibrary ? "green" : "gray"}>
              {inLibrary ? t("labels.inLibrary") : t("labels.notInLibrary")}
            </span>
          )}
        </div>

        <div className={classes.actions} onClick={(event) => event.stopPropagation()}>
          {number != null &&
            (narrowViewport ? (
              <HintedActionIcon
                variant="subtle"
                size="sm"
                disabled={busy}
                label={t("actions.scrape")}
                onClick={onScrape}
              >
                <IconRefresh size={15} />
              </HintedActionIcon>
            ) : (
              <Button size="compact-xs" variant="default" disabled={busy} onClick={onScrape}>
                {t("actions.scrape")}
              </Button>
            ))}
          {menu}
        </div>
      </div>

      {expanded ? (
        <div className={classes.body}>
          <div className={classes.bodyInner}>
            <FeedHtml html={item.description} />
          </div>
        </div>
      ) : null}
    </Box>
  );
}
