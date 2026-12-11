import { AspectRatio, Box, Card, Center, Group, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconUserFilled } from "@tabler/icons-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { memo, useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { batchMetadataMutation, listMetadataQueryKey } from "@/client/@tanstack/react-query.gen";
import type { MetadataListItem } from "@/client/types.gen";
import {
  IconCalendarFilled,
  IconCheckFilled,
  IconHeartFilled,
  IconStarFilled,
} from "@/components/icons/solid";
import { FilePhaseOverlay } from "@/components/media/file-phase-badges";
import { OverlayChip, OverlayChipLabel } from "@/components/media/overlay-chip";
import { ProxyImage } from "@/components/media/proxy-image";
import { VrOverlayChip } from "@/components/media/vr-badge";
import { useFavoritePending } from "@/hooks/use-favorite-pending";
import { extractErrorMessage } from "@/lib/api-error";
import { ageAtRelease } from "@/lib/format-birthday";
import { formatReleaseYearMonth } from "@/lib/format-release";
import { DEFAULT_POSTER_RATIO, posterImageUrl, rememberImageRatio } from "@/lib/media/poster-image";
import classes from "@/components/media/poster-card.module.css";

interface PosterCardProps {
  item: MetadataListItem;
  /** 传入时按影片发行日标注演员当时年龄 (演员详情出演墙). */
  actorBirthday?: string | null;
  /** 覆盖卡片图片 (语义检索命中剧照); 未给则使用条目的海报. */
  imageUrl?: string | null;
  /** 图片宽高比; 剧照按 16:9 显示, 默认为海报竖版宽高比. */
  imageRatio?: number;
  /** 实测到图片比例后通知外层重算行宽. */
  onImageRatioChange?: () => void;
  /** 已选中; 未传 `onToggleSelect` 时不渲染选择框. */
  selected?: boolean;
  /** 切换选中; 传入后卡片右上角出现选择框. */
  onToggleSelect?: (id: number) => void;
}

/**
 * 加载失败退化为番号占位块.
 *
 * 走 memo: 列表追加一页或比例到达时, 入参 (条目对象、地址、比例) 未变的卡片跳过重渲染.
 */
export const PosterCard = memo(function PosterCard({
  item,
  actorBirthday,
  imageUrl,
  imageRatio = DEFAULT_POSTER_RATIO,
  onImageRatioChange,
  selected = false,
  onToggleSelect,
}: PosterCardProps) {
  const { t } = useTranslation(["metadata", "common"]);
  const queryClient = useQueryClient();
  const [errored, setErrored] = useState(false);
  const posterUrl = posterImageUrl(item, imageUrl);
  const showImage = posterUrl && !errored;
  const actors = item.actors ?? [];
  const actorsLabel = actors.length > 0 ? actors.join(" / ") : null;
  const releaseLabel = formatReleaseYearMonth(item.release);
  const ageThen = ageAtRelease(actorBirthday, item.release);

  const favorite = useMutation({
    ...batchMetadataMutation(),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: listMetadataQueryKey() }),
    onError: (err) =>
      notifications.show({
        message: extractErrorMessage(err, t("common:toast.operationFailed")),
        color: "red",
      }),
  });
  const { pendingIds, run } = useFavoritePending();
  const favoritePending = pendingIds.has(item.id);

  function toggleFavorite(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    void run(item.id, async () => {
      await favorite.mutateAsync({
        body: { ids: [item.id], action: item.is_favorite ? "unfavorite" : "favorite" },
      });
    });
  }

  const media = showImage ? (
    <ProxyImage
      src={posterUrl}
      alt={item.number}
      loading="lazy"
      referrerPolicy="no-referrer"
      style={{ display: "block" }}
      onLoad={(event) => {
        const { naturalWidth, naturalHeight } = event.currentTarget;
        if (rememberImageRatio(posterUrl, naturalWidth, naturalHeight)) onImageRatioChange?.();
      }}
      onError={() => setErrored(true)}
    />
  ) : (
    <Center bg="var(--mantine-color-default-hover)" h="100%">
      <Text size="sm" ff="monospace" c="dimmed" ta="center" px="xs">
        {item.number}
      </Text>
    </Center>
  );

  return (
    <Card
      padding={0}
      radius="md"
      withBorder
      className={`${classes.card}${selected ? ` ${classes.selected}` : ""}`}
      style={{ overflow: "hidden" }}
    >
      <Box pos="relative">
        <Link
          to="/meta/$metadataId"
          params={{ metadataId: String(item.id) }}
          style={{ textDecoration: "none", color: "inherit", display: "block" }}
        >
          <AspectRatio ratio={imageRatio}>{media}</AspectRatio>
        </Link>
        <FilePhaseOverlay
          phase={item.file_phase}
          topLeft={item.vr ? <VrOverlayChip /> : undefined}
          bottomLeft={<span className={classes.overlayNumber}>{item.number}</span>}
          bottomExtra={
            ageThen != null ? (
              <OverlayChip>
                <IconUserFilled size={12} color="var(--am-violet-on-media)" />
                <OverlayChipLabel>{t("actors.ageShort", { age: ageThen })}</OverlayChipLabel>
              </OverlayChip>
            ) : undefined
          }
          bottomRight={
            item.score != null ? (
              <OverlayChip>
                <IconStarFilled
                  size={11}
                  color="var(--am-gold-on-media)"
                  fill="var(--am-gold-on-media)"
                />
                <OverlayChipLabel color="var(--am-gold-on-media)">
                  {item.score.toFixed(2)}
                </OverlayChipLabel>
              </OverlayChip>
            ) : undefined
          }
        />
        {onToggleSelect != null && (
          <button
            type="button"
            className={`${classes.select}${selected ? ` ${classes.selectActive}` : ""}`}
            role="checkbox"
            aria-checked={selected}
            aria-label={t("common:batch.select")}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onToggleSelect(item.id);
            }}
          >
            {selected && <IconCheckFilled size={12} stroke={3} />}
          </button>
        )}
      </Box>
      <Box px="xs" py={8}>
        <Link
          to="/meta/$metadataId"
          params={{ metadataId: String(item.id) }}
          style={{ textDecoration: "none", color: "inherit", display: "block" }}
        >
          {actorsLabel && (
            <div className={classes.actors} title={actorsLabel}>
              <IconUserFilled size={11} stroke={2} style={{ flexShrink: 0 }} />
              <Text component="span" className={classes.actorsText} lineClamp={1}>
                {actorsLabel}
              </Text>
            </div>
          )}
        </Link>
        <Group justify="space-between" wrap="nowrap" gap={6} mt={3}>
          {releaseLabel ? (
            <Link
              to="/meta/$metadataId"
              params={{ metadataId: String(item.id) }}
              style={{ textDecoration: "none", color: "inherit", minWidth: 0 }}
            >
              <Text component="div" className={classes.meta}>
                <IconCalendarFilled
                  size={11}
                  style={{ verticalAlign: "-1px", marginRight: 4 }}
                  aria-hidden
                />
                {releaseLabel}
              </Text>
            </Link>
          ) : (
            <span />
          )}
          <button
            type="button"
            className={`${classes.fav}${item.is_favorite ? ` ${classes.favActive}` : ""}`}
            aria-pressed={item.is_favorite === true}
            aria-label={item.is_favorite ? t("favorite.remove") : t("favorite.add")}
            disabled={favoritePending}
            onClick={toggleFavorite}
          >
            <IconHeartFilled size={13} />
          </button>
        </Group>
      </Box>
    </Card>
  );
});
