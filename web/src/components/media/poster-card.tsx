import { AspectRatio, Box, Card, Center, Text } from "@mantine/core";
import { IconCalendarFilled, IconStarFilled, IconUserFilled } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import { memo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { MetadataListItem } from "@/client/types.gen";
import { FilePhaseOverlay } from "@/components/media/file-phase-badges";
import { OverlayChip, OverlayChipLabel } from "@/components/media/overlay-chip";
import { ProxyImage } from "@/components/media/proxy-image";
import { VrOverlayChip } from "@/components/media/vr-badge";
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
}: PosterCardProps) {
  const { t } = useTranslation("metadata");
  const [errored, setErrored] = useState(false);
  const posterUrl = posterImageUrl(item, imageUrl);
  const showImage = posterUrl && !errored;
  const actors = item.actors ?? [];
  const actorsLabel = actors.length > 0 ? actors.join(" / ") : null;
  const releaseLabel = formatReleaseYearMonth(item.release);
  const ageThen = ageAtRelease(actorBirthday, item.release);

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
    <Link
      to="/meta/$metadataId"
      params={{ metadataId: String(item.id) }}
      style={{ textDecoration: "none", color: "inherit", display: "block" }}
    >
      <Card
        padding={0}
        radius="md"
        withBorder
        className={classes.card}
        style={{ overflow: "hidden" }}
      >
        <Box pos="relative">
          <AspectRatio ratio={imageRatio}>{media}</AspectRatio>
          <FilePhaseOverlay
            phase={item.file_phase}
            bottomExtra={
              ageThen != null ? (
                <OverlayChip>
                  <IconUserFilled size={12} color="var(--am-violet-on-media)" />
                  <OverlayChipLabel>{t("actors.ageShort", { age: ageThen })}</OverlayChipLabel>
                </OverlayChip>
              ) : undefined
            }
            topRight={item.vr ? <VrOverlayChip /> : undefined}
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
        </Box>
        <Box px="xs" py={8}>
          <Text className={classes.number} fw={600} ff="monospace" lineClamp={1}>
            {item.number}
          </Text>
          {actorsLabel && (
            <div className={classes.actors} title={actorsLabel}>
              <IconUserFilled size={11} stroke={2} style={{ flexShrink: 0 }} />
              <Text component="span" className={classes.actorsText} lineClamp={1}>
                {actorsLabel}
              </Text>
            </div>
          )}
          {releaseLabel && (
            <Text component="div" className={classes.meta} mt={3}>
              <IconCalendarFilled
                size={11}
                style={{ verticalAlign: "-1px", marginRight: 4 }}
                aria-hidden
              />
              {releaseLabel}
            </Text>
          )}
        </Box>
      </Card>
    </Link>
  );
});
