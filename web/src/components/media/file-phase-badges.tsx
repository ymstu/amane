import { Box, Group } from "@mantine/core";
import {
  IconBadgeHdFilled,
  IconBlurFilled,
  IconDropletFilled,
  IconSubtitlesFilled,
} from "@tabler/icons-react";
import { IconLockOpen, IconEyeFilled } from "@/components/icons/solid";
import type { TFunction } from "i18next";
import type { ComponentType, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { FilePhaseSummary, Mosaic } from "@/client/types.gen";
import { OverlayTag, type OverlayTone } from "@/components/media/overlay-tag";

export type FilePhaseLike = {
  has_subtitle?: boolean;
  /** 条目相位才有: 有码 / 无码由条目类型决定, 与挂载文件无关. */
  censored?: boolean;
  uncensored?: boolean;
  mosaics?: Array<Mosaic>;
  /** 文件相位: 这一份文件自己的马赛克标记. */
  mosaic?: Mosaic | null;
  definition?: string | null;
};

type PhaseChipKey = "sub" | "cen" | "u" | "crack" | "leak" | "def";

type PhaseChip = { key: PhaseChipKey; label: string };

type PhaseChipMeta = {
  tone: OverlayTone;
  Icon: ComponentType<{ size?: number | string }>;
};

const PHASE_CHIP = {
  sub: { tone: "green", Icon: IconSubtitlesFilled },
  cen: { tone: "gray", Icon: IconBlurFilled },
  u: { tone: "red", Icon: IconEyeFilled },
  crack: { tone: "violet", Icon: IconLockOpen },
  leak: { tone: "cyan", Icon: IconDropletFilled },
  def: { tone: "blue", Icon: IconBadgeHdFilled },
} as const satisfies Record<PhaseChipKey, PhaseChipMeta>;

/** 有码按性质给: 带无码标记的副本算无码, 不亮有码; 条目 overlay 与文件行共用. */
function showsCensored(phase: FilePhaseLike): boolean {
  return phase.censored === true;
}

/** 无码: 条目给了布尔值就用它 (类型已并上文件标记), 否则退回看这一份文件自己的标记. */
function showsUncensored(phase: FilePhaseLike): boolean {
  if (phase.uncensored != null) return phase.uncensored;
  return phase.mosaic === "uncensored";
}

function hasMosaic(phase: FilePhaseLike, mosaic: Mosaic): boolean {
  if (phase.mosaics?.includes(mosaic)) return true;
  return phase.mosaic === mosaic;
}

function mosaicChips(phase: FilePhaseLike, t: TFunction<"metadata">): PhaseChip[] {
  const chips: PhaseChip[] = [];
  if (showsCensored(phase)) {
    chips.push({ key: "cen", label: t("filePhase.censored") });
  }
  if (showsUncensored(phase)) {
    chips.push({ key: "u", label: t("filePhase.uncensored") });
  }
  if (hasMosaic(phase, "cracked")) {
    chips.push({ key: "crack", label: t("filePhase.cracked") });
  }
  if (hasMosaic(phase, "leaked")) {
    chips.push({ key: "leak", label: t("filePhase.leaked") });
  }
  return chips;
}

function mediaChips(phase: FilePhaseLike, t: TFunction<"metadata">): PhaseChip[] {
  const chips: PhaseChip[] = [];
  if (phase.has_subtitle) {
    chips.push({ key: "sub", label: t("filePhase.subtitle") });
  }
  if (phase.definition) {
    chips.push({ key: "def", label: phase.definition });
  }
  return chips;
}

function PhaseOverlayChip({ chip }: { chip: PhaseChip }) {
  const meta = PHASE_CHIP[chip.key];
  return (
    <OverlayTag tone={meta.tone} surface="media" icon={<meta.Icon size={12} />}>
      {chip.label}
    </OverlayTag>
  );
}

interface FilePhaseBadgesProps {
  phase: FilePhaseLike | FilePhaseSummary | null | undefined;
}

/** 条目相位与文件行共用: 有码 / 无码取条目相位, 破解 / 流出 / 中字 / 分辨率取文件行. */
export function FilePhaseBadges({ phase }: FilePhaseBadgesProps) {
  const { t } = useTranslation("metadata");
  if (phase == null) return null;

  const media = mediaChips(phase, t);
  const badges = [
    ...media.filter((chip) => chip.key === "sub"),
    ...mosaicChips(phase, t),
    ...media.filter((chip) => chip.key === "def"),
  ];
  if (badges.length === 0) return null;

  return (
    <Group gap={4} wrap="wrap">
      {badges.map((badge) => {
        const meta = PHASE_CHIP[badge.key];
        return (
          <OverlayTag key={badge.key} tone={meta.tone} icon={<meta.Icon size={12} />}>
            {badge.label}
          </OverlayTag>
        );
      })}
    </Group>
  );
}

// 上下各一条横带, 两端各占一个角. 右角按内容宽度钉在角上, 左角占掉剩余宽度并在
// 自己内部折行; 两者在同一个 flex 流里, 因此不会互相重叠.
const CORNER_BAND = {
  position: "absolute",
  left: 6,
  right: 6,
  display: "flex",
  // 两个角实在并排放不下时整条横带折行, 绝不交叠.
  flexWrap: "wrap",
  gap: 6,
  zIndex: 1,
  // 水印只是展示, 点击交给下面的链接, 不拦截指针.
  pointerEvents: "none",
} as const;

const CORNER_TOP_BAND = { ...CORNER_BAND, top: 6, alignItems: "flex-start" } as const;
const CORNER_BOTTOM_BAND = { ...CORNER_BAND, bottom: 6, alignItems: "flex-end" } as const;

const CORNER_LEFT = {
  display: "flex",
  flexWrap: "wrap",
  gap: 4,
  flex: "1 1 auto",
  // 至少容得下最宽的一枚; 再挤就让整条横带折行, 而不是压到右角身上.
  minWidth: "min-content",
} as const;
const CORNER_RIGHT = {
  display: "flex",
  gap: 4,
  flex: "0 0 auto",
  marginLeft: "auto",
  justifyContent: "flex-end",
} as const;

interface FilePhaseOverlayProps {
  phase: FilePhaseLike | FilePhaseSummary | null | undefined;
  /** 左上角追加 (VR), 与中字/分辨率同组. */
  topLeft?: ReactNode;
  /** 左下角追加 (番号), 与出演年龄同组. */
  bottomLeft?: ReactNode;
  /** 左下角追加 (出演年龄), 排在番号之后. */
  bottomExtra?: ReactNode;
  /** 右上角追加 (选择框等), 与马赛克组同角. */
  topRight?: ReactNode;
  /** 右下角追加 (评分), 与马赛克组同角. */
  bottomRight?: ReactNode;
}

/** 海报/封面 CSS 水印. 左上马赛克组 + 中字/分辨率, 左下番号与年龄; 样式对齐右角 chip. */
export function FilePhaseOverlay({
  phase,
  topLeft,
  bottomLeft,
  bottomExtra,
  topRight,
  bottomRight,
}: FilePhaseOverlayProps) {
  const { t } = useTranslation("metadata");
  const mosaic = phase != null ? mosaicChips(phase, t) : [];
  const media = phase != null ? mediaChips(phase, t) : [];

  return (
    <>
      {(mosaic.length > 0 || media.length > 0 || topLeft != null || topRight != null) && (
        <Box style={CORNER_TOP_BAND}>
          <Box style={CORNER_LEFT}>
            {media
              .filter((chip) => chip.key === "sub")
              .map((chip) => (
                <PhaseOverlayChip key={chip.key} chip={chip} />
              ))}
            {mosaic.map((chip) => (
              <PhaseOverlayChip key={chip.key} chip={chip} />
            ))}
            {media
              .filter((chip) => chip.key === "def")
              .map((chip) => (
                <PhaseOverlayChip key={chip.key} chip={chip} />
              ))}
            {topLeft}
          </Box>
          <Box style={CORNER_RIGHT}>{topRight}</Box>
        </Box>
      )}
      {(bottomLeft != null || bottomExtra != null || bottomRight != null) && (
        <Box style={CORNER_BOTTOM_BAND}>
          <Box style={CORNER_LEFT}>
            {bottomLeft}
            {bottomExtra}
          </Box>
          <Box style={CORNER_RIGHT}>{bottomRight}</Box>
        </Box>
      )}
    </>
  );
}
