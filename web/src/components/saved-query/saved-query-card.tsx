import { ActionIcon, Checkbox, Group } from "@mantine/core";
import { IconTrashFilled } from "@tabler/icons-react";
import { IconDownloadFilled, IconPencilFilled } from "@/components/icons/solid";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { SavedQueryEntity, SavedQueryResponse } from "@/client/types.gen";
import { formatRelativeTime } from "@/lib/format-relative-time";
import { SAVED_QUERY_ENTITY_LABEL_KEY } from "@/lib/saved-query/display";
import classes from "./saved-query-card.module.css";

const ENTITY_TONE: Record<SavedQueryEntity, "blue" | "violet" | "gray"> = {
  metadata: "blue",
  actor: "violet",
  data: "gray",
};

/** 用 Link 承载行主体, 保留中键 / 修饰键新标签页与复制链接. */
function SavedQueryRowLink({
  query,
  children,
}: {
  query: SavedQueryResponse;
  children: ReactNode;
}) {
  if (query.entity === "metadata") {
    return (
      <Link to="/meta" search={{ saved_query_id: query.id }} className={classes.main}>
        {children}
      </Link>
    );
  }
  if (query.entity === "actor") {
    return (
      <Link to="/actors" search={{ saved_query_id: query.id }} className={classes.main}>
        {children}
      </Link>
    );
  }
  return (
    <Link
      to="/saved-queries/$queryId"
      params={{ queryId: String(query.id) }}
      className={classes.main}
    >
      {children}
    </Link>
  );
}

export function SavedQueryCard({
  query,
  hitCount,
  selected,
  onToggleSelect,
  onEdit,
  onDelete,
  onDownload,
}: {
  query: SavedQueryResponse;
  hitCount: number | undefined;
  selected: boolean;
  onToggleSelect: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onDownload: () => void;
}) {
  const { t, i18n } = useTranslation(["savedQueries", "common"]);

  return (
    <div className={classes.row} data-selected={selected ? "true" : undefined}>
      <Checkbox size="xs" checked={selected} onChange={onToggleSelect} aria-label={query.name} />
      <SavedQueryRowLink query={query}>
        <span className={classes.name}>{query.name}</span>
        <span className={classes.desc}>{query.description.trim() || "—"}</span>
      </SavedQueryRowLink>
      <span className={classes.conditions}>
        <span className={classes.tag} data-tone={ENTITY_TONE[query.entity]}>
          {t(SAVED_QUERY_ENTITY_LABEL_KEY[query.entity])}
        </span>
        <code className={classes.sql} title={query.sql}>
          {query.sql}
        </code>
      </span>
      <span className={classes.count}>{hitCount == null ? "—" : hitCount.toLocaleString()}</span>
      <span className={classes.updated}>
        {formatRelativeTime(query.updated_at, i18n.language, t("justNow"))}
      </span>
      <Group gap={2} wrap="nowrap" justify="flex-end" className={classes.actions}>
        <ActionIcon
          variant="subtle"
          color="gray"
          size="sm"
          aria-label={t("common:actions.edit")}
          onClick={onEdit}
        >
          <IconPencilFilled size={15} />
        </ActionIcon>
        <ActionIcon
          variant="subtle"
          color="gray"
          size="sm"
          aria-label={t("download")}
          onClick={onDownload}
        >
          <IconDownloadFilled size={15} />
        </ActionIcon>
        <ActionIcon
          variant="subtle"
          color="red"
          size="sm"
          aria-label={t("delete")}
          onClick={onDelete}
        >
          <IconTrashFilled size={15} />
        </ActionIcon>
      </Group>
    </div>
  );
}
