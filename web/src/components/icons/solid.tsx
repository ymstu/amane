import type { IconProps as TablerIconProps, Icon as TablerIcon } from "@tabler/icons-react";
import { useId } from "react";

/**
 * 设计稿里需要但 Tabler 没有实心变体的图标.
 *
 * 统一 24 网格、`fill: currentColor`, 与 @tabler/icons 的 *Filled 图标同规格混用;
 * 因此签名对齐 Tabler 的 `Icon` 类型 (含 stroke 等可忽略属性), 便于共用侧栏图标表.
 * 导出名与 Tabler 的线性同名 (如 `IconRefresh`), 便于把整批线性图标按名字换到本模块.
 */
export type IconProps = TablerIconProps;
export type IconComponent = TablerIcon;

function base({ size = 17, stroke: _stroke, ...rest }: IconProps) {
  return {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "currentColor",
    xmlns: "http://www.w3.org/2000/svg",
    "aria-hidden": true,
    focusable: false,
    ...rest,
  } as const;
}

/**
 * 侧栏导航图标: 逐条对齐设计稿路径.
 *
 * Tabler 的同名 *Filled 只是近似 (片库被画成九宫格、插件缺口方向不同、任务多出一个色块),
 * 缩小到 17px 后差异明显, 所以这一组不换用 Tabler, 直接采用设计稿的 24 网格路径.
 */

/** 实心 RSS: 左下角发射点 + 两道弧. */
export function RssFilledIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="5" cy="19" r="2.2" />
      <path d="M3 10.8v3.2A7 7 0 0 1 10 21h3.2A10.2 10.2 0 0 0 3 10.8Z" />
      <path d="M3 4.5v3.2A13.3 13.3 0 0 1 16.3 21h3.2A16.5 16.5 0 0 0 3 4.5Z" />
    </svg>
  );
}

/** 实心双人: 后一位在右下角压出缺口. */
export function UsersFilledIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="9" cy="8" r="3.6" />
      <path d="M2.5 20c0-3.6 2.9-6.4 6.5-6.4s6.5 2.8 6.5 6.4v.5H2.5V20Z" />
      <circle cx="17.2" cy="8.6" r="2.9" />
      <path d="M16.6 14.2c2.8.3 4.9 2.6 4.9 5.4v.4h-4.2c0-2.2-.6-4.1-1.7-5.6.3-.1.7-.2 1-.2Z" />
    </svg>
  );
}

/** 智能体: 一大一小两颗四角星. */
export function IconSparklesFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M11 2.5l2.2 5.8 5.8 2.2-5.8 2.2L11 18.5l-2.2-5.8L3 10.5l5.8-2.2z" />
      <path d="M18.4 14.5l1.2 3.1 3.1 1.2-3.1 1.2-1.2 3.1-1.2-3.1-3.1-1.2 3.1-1.2z" />
    </svg>
  );
}

/** 片库: 带上下片孔的胶片框. */
export function IconMovieFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        fillRule="evenodd"
        d="M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5Zm2 1v2h2V6H5Zm4 0v2h6V6H9Zm8 0v2h2V6h-2ZM5 17v2h2v-2H5Zm4 0v2h6v-2H9Zm8 0v2h2v-2h-2Z"
      />
    </svg>
  );
}

/** 分类: 斜置标签 + 左上圆孔. */
export function IconTagFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        fillRule="evenodd"
        d="M4 4.5A1.5 1.5 0 0 1 5.5 3h6.6c.5 0 1 .2 1.4.6l6.9 6.9a2 2 0 0 1 0 2.8l-6.1 6.1a2 2 0 0 1-2.8 0L4.6 12.5A2 2 0 0 1 4 11.1V4.5ZM8.2 9a1.3 1.3 0 1 0 0-2.6 1.3 1.3 0 0 0 0 2.6Z"
      />
    </svg>
  );
}

/** 收藏查询: 书签, 底部 V 形缺口. */
export function IconBookmarkFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1Z" />
    </svg>
  );
}

/** 媒体库: 单层文件夹. */
export function IconFolderFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h3.7c.6 0 1.2.2 1.6.6L12.6 7h5.9A2.5 2.5 0 0 1 21 9.5v8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5Z" />
    </svg>
  );
}

/** 插件: 上下左右各一个凸榫的拼图块. */
export function IconPuzzleFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M9.5 3.5a2.5 2.5 0 0 1 5 0c0 .9-.6 1.3-.6 1.9 0 .6.5 1 1 1H18a1 1 0 0 1 1 1v2.7c0 .6.4 1 1 1s1-.6 1.9-.6a2.5 2.5 0 0 1 0 5c-.9 0-1.3-.6-1.9-.6-.6 0-1 .4-1 1V18a1 1 0 0 1-1 1h-3c-.5 0-1 .4-1 1 0 .6.6 1 .6 1.9a2.5 2.5 0 0 1-5 0c0-.9.6-1.3.6-1.9 0-.6-.5-1-1-1H5a1 1 0 0 1-1-1v-3c0-.5-.4-1-1-1-.6 0-1 .6-1.9.6a2.5 2.5 0 0 1 0-5c.9 0 1.3.6 1.9.6.6 0 1-.4 1-1V7a1 1 0 0 1 1-1h2.5c.5 0 1-.4 1-1 0-.6-.6-1-.6-1.9Z" />
    </svg>
  );
}

/** 订阅源: 顶层菱形 + 两道层叠人字. */
export function IconLayersFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 2l9 4.5-9 4.5-9-4.5z" />
      <path d="M3 11l9 4.5 9-4.5v2L12 18l-9-5z" />
      <path d="M3 15l9 4.5 9-4.5v2L12 22l-9-5z" />
    </svg>
  );
}

/** 手册: 摊开的两页, 中缝留缝. */
export function IconBookFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 5a2 2 0 0 1 2-2h5v16H5a2 2 0 0 0-2 2V5z" />
      <path d="M11 3h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2h-6V3z" />
    </svg>
  );
}

/** 任务: 三行圆点 + 横条. */
export function IconListFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="9" y="4.5" width="12" height="2.5" rx="1.25" />
      <rect x="9" y="10.75" width="12" height="2.5" rx="1.25" />
      <rect x="9" y="17" width="12" height="2.5" rx="1.25" />
      <circle cx="4.5" cy="5.75" r="1.6" />
      <circle cx="4.5" cy="12" r="1.6" />
      <circle cx="4.5" cy="18.25" r="1.6" />
    </svg>
  );
}

/** 计划: 实心表盘, 指针镂空. */
export function IconClockFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        fillRule="evenodd"
        d="M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19ZM13.5 6.5h-3v6.7l5 2.9 1.5-2.6-3.5-1.9V6.5Z"
      />
    </svg>
  );
}

/** 日志: 素面文件, 右上折角. */
export function IconFileFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        fillRule="evenodd"
        d="M5 3a1 1 0 0 1 1-1h7l6 6v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3Zm8 1v5h5l-5-5Z"
      />
    </svg>
  );
}

/** 网络: 经纬线地球. */
export function IconWorldFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        fillRule="evenodd"
        d="M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19ZM12 4c1.5 0 2.7 3.6 2.7 8s-1.2 8-2.7 8-2.7-3.6-2.7-8 1.2-8 2.7-8ZM3 11.1h18v1.8H3Z"
      />
    </svg>
  );
}

export const IconRss = RssFilledIcon;

/** 顺时针刷新: 缺口在右上, 箭头填满缺口. */
export function IconRefresh(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 2.4A9.6 9.6 0 1 0 21.6 12h-3.2A6.4 6.4 0 1 1 12 5.6V2.4Z" />
      <path d="M11.4.6 19.2 3.3 11.4 6.6V.6Z" />
    </svg>
  );
}

export const IconReload = IconRefresh;

/** 逆时针旋转. */
export function IconRotate(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 2.4A9.6 9.6 0 1 1 2.4 12h3.2A6.4 6.4 0 1 0 12 5.6V2.4Z" />
      <path d="M12.6.6 4.8 3.3 12.6 6.6V.6Z" />
    </svg>
  );
}

export const IconRotateClockwise = IconRefresh;

/** 两个箭头向中缝汇聚, 合流后向下. */
export function IconArrowMerge(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M2.6 2.2h3.1l6.3 6.4-2.2 2.2-7.2-7.3V2.2Z" />
      <path d="M21.4 2.2v1.3l-7.2 7.3-2.2-2.2 6.3-6.4h3.1Z" />
      <rect x="10.7" y="10.2" width="2.6" height="8" rx="1.3" />
      <path d="M12 22.4 7.6 16.9h8.8L12 22.4Z" />
    </svg>
  );
}

/** 时钟 + 播放: 定时任务的「立即运行」. */
export function IconClockPlay(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        fillRule="evenodd"
        d="M11 1.8a9.4 9.4 0 1 0 0 18.8 9.4 9.4 0 0 0 0-18.8Zm-.9 4h1.8v5.3l3.2 1.9-.9 1.5-4.1-2.4V5.8Z"
      />
      <path d="M15.6 12.2 21.4 15.4l-5.8 3.2v-6.4Z" />
    </svg>
  );
}

/** 实心星 + 斜杠缺口: 取消收藏. 缺口靠 mask 挖出, 不依赖底色. */
export function IconStarOff(props: IconProps) {
  const maskId = useId();
  return (
    <svg {...base(props)}>
      <defs>
        <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
          <rect x="0" y="0" width="24" height="24" fill="#fff" />
          <path
            d="M2.2 2.2 4.4 0l19.4 19.4-2.2 2.2L2.2 2.2Z"
            fill="#000"
            transform="translate(-1.1 1.1)"
          />
        </mask>
      </defs>
      <path
        mask={`url(#${maskId})`}
        d="M11.3 2.4a.8.8 0 0 1 1.4 0l2.2 4.6 5 .7a.8.8 0 0 1 .45 1.36l-3.6 3.56.86 5.03a.8.8 0 0 1-1.17.84L12 16.25l-4.44 2.24a.8.8 0 0 1-1.17-.84l.86-5.03-3.6-3.56A.8.8 0 0 1 4.1 7.7l5-.7 2.2-4.6Z"
      />
    </svg>
  );
}

/** 橡皮擦: 45° 斜置的块, 下端切成擦面. */
export function IconEraser(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M14.9 2.9a2.6 2.6 0 0 1 3.7 0l2.5 2.5a2.6 2.6 0 0 1 0 3.7l-8.4 8.4H21v2.6H8.2l-4-4a2.6 2.6 0 0 1 0-3.7l10.7-9.5Z" />
    </svg>
  );
}

/** 文件夹 + 向下箭头: 导出 / 收进本地. */
export function IconFolderDown(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        fillRule="evenodd"
        d="M3 5.6a2 2 0 0 1 2-2h4.2l2 2.4H19a2 2 0 0 1 2 2v10.4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5.6Zm8.1 3.1h1.8v4.4l1.8-1.8 1.3 1.3-3.9 4-3.9-4 1.3-1.3 1.8 1.8V8.7Z"
      />
    </svg>
  );
}

/* ---------------- 设计稿通用图标 ---------------- */

/** 设计稿 `arrow`: 圆角实心右箭头. */
const ARROW_PATH = "M4 10.8h12.2l-5.5-5.5L12.4 3.6 21 12l-8.6 8.4-1.7-1.7 5.5-5.5H4z";

/** 设计稿 `chevron`: 向下尖角. */
const CHEVRON_PATH = "M12 15.8 5.2 9l1.8-1.8 5 5 5-5L18.8 9z";

function rotated(path: string, angle: number) {
  return (
    <g transform={`rotate(${angle} 12 12)`}>
      <path d={path} />
    </g>
  );
}

export function IconArrowRight(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d={ARROW_PATH} />
    </svg>
  );
}

export function IconArrowLeft(props: IconProps) {
  return <svg {...base(props)}>{rotated(ARROW_PATH, 180)}</svg>;
}

export function IconArrowUp(props: IconProps) {
  return <svg {...base(props)}>{rotated(ARROW_PATH, -90)}</svg>;
}

export function IconArrowDown(props: IconProps) {
  return <svg {...base(props)}>{rotated(ARROW_PATH, 90)}</svg>;
}

export function IconChevronDownFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d={CHEVRON_PATH} />
    </svg>
  );
}

export function IconChevronUpFilled(props: IconProps) {
  return <svg {...base(props)}>{rotated(CHEVRON_PATH, 180)}</svg>;
}

export function IconChevronRightFilled(props: IconProps) {
  return <svg {...base(props)}>{rotated(CHEVRON_PATH, -90)}</svg>;
}

export function IconChevronUp(props: IconProps) {
  return <IconChevronUpFilled {...props} />;
}

export function IconChevronLeft(props: IconProps) {
  return <svg {...base(props)}>{rotated(CHEVRON_PATH, 90)}</svg>;
}

/** 搜索: 放大镜. */
export function IconSearchFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        fillRule="evenodd"
        d="M10.5 2a8.5 8.5 0 0 1 6.7 13.8l4.5 4.5-2.4 2.4-4.5-4.5A8.5 8.5 0 1 1 10.5 2Zm0 3.5a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z"
      />
    </svg>
  );
}

/** 设置: 齿轮. */
export function IconSettingsFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        fillRule="evenodd"
        d="M10.4 2h3.2l.5 2.6c.7.2 1.3.5 1.9.9l2.4-1 2.2 2.2-1 2.4c.4.6.7 1.2.9 1.9l2.5.5v3.2l-2.5.5c-.2.7-.5 1.3-.9 1.9l1 2.4-2.2 2.2-2.4-1c-.6.4-1.2.7-1.9.9l-.5 2.5h-3.2l-.5-2.5c-.7-.2-1.3-.5-1.9-.9l-2.4 1-2.2-2.2 1-2.4c-.4-.6-.7-1.2-.9-1.9L1.5 13.6v-3.2l2.5-.5c.2-.7.5-1.3.9-1.9l-1-2.4 2.2-2.2 2.4 1c.6-.4 1.2-.7 1.9-.9L10.4 2ZM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"
      />
    </svg>
  );
}

/** 月亮: 主题切换. */
export function IconMoonFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M20.5 14.6A9 9 0 0 1 9.4 3.5 9.2 9.2 0 1 0 20.5 14.6Z" />
    </svg>
  );
}

/** 通知铃铛. */
export function IconBellFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 2a6 6 0 0 1 6 6c0 4.5 1.5 6 2.4 6.8H3.6C4.5 14 6 12.5 6 8a6 6 0 0 1 6-6Z" />
      <path d="M9.5 18h5a2.5 2.5 0 0 1-5 0Z" />
    </svg>
  );
}

/** 加号. */
export function IconPlusFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M10.8 3.5h2.4v7.3h7.3v2.4h-7.3v7.3h-2.4v-7.3H3.5v-2.4h7.3Z" />
    </svg>
  );
}

/** 编辑: 铅笔. */
export function IconPencilFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 21l1.4-4.8L16.2 4.4 19.6 7.8 7.8 19.6 3 21Z" />
      <path d="M14.8 5.8l3.4 3.4 1.6-1.6a2.4 2.4 0 0 0-3.4-3.4l-1.6 1.6Z" />
    </svg>
  );
}

/** 更多: 三点. */
export function IconDotsFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="5" cy="12" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="19" cy="12" r="1.8" />
    </svg>
  );
}

/** 对勾. */
export function IconCheckFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M9.4 17.6 3.8 12l2.1-2.1 3.5 3.5L18.1 4.7l2.1 2.1z" />
    </svg>
  );
}

/** 筛选: 漏斗. */
export function IconFilterFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 4h18l-7 8.2V20l-4 2v-9.8z" />
    </svg>
  );
}

/** 评分: 五角星. */
export function IconStarFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 2.8l2.8 5.7 6.3 1-4.6 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.5l6.3-1z" />
    </svg>
  );
}

/** 下载. */
export function IconDownloadFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M10.8 3h2.4v9.2l3.2-3.2 1.7 1.7-6.1 6.1-6.1-6.1 1.7-1.7 3.2 3.2z" />
      <path d="M4 19h16v2H4z" />
    </svg>
  );
}

/** 关闭. */
export function IconXFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M6.4 3l5.6 5.6L17.6 3 21 6.4 15.4 12 21 17.6 17.6 21 12 15.4 6.4 21 3 17.6 8.6 12 3 6.4z" />
    </svg>
  );
}

/** 锁. */
export function IconLockFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M7 10V7a5 5 0 0 1 10 0v3h-2.5V7a2.5 2.5 0 0 0-5 0v3z" />
    </svg>
  );
}

/** 播放. */
export function IconPlayerPlayFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M8 4.5v15l13-7.5z" />
    </svg>
  );
}

/** 暂停. */
export function IconPlayerPauseFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="6" y="4" width="4" height="16" rx="1.4" />
      <rect x="14" y="4" width="4" height="16" rx="1.4" />
    </svg>
  );
}

/** 眼睛. */
export function IconEyeFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        fillRule="evenodd"
        d="M12 5c5.5 0 9.7 5.4 10.7 7-1 1.6-5.2 7-10.7 7S2.3 13.6 1.3 12C2.3 10.4 6.5 5 12 5Zm0 3.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6Z"
      />
    </svg>
  );
}

/** 链接. */
export function IconLinkFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M9.8 7H7.2a5 5 0 0 0 0 10h2.6v-2.8H7.2a2.2 2.2 0 0 1 0-4.4h2.6zM14.2 7h2.6a5 5 0 0 1 0 10h-2.6v-2.8h2.6a2.2 2.2 0 0 0 0-4.4h-2.6z" />
      <rect x="7.5" y="10.6" width="9" height="2.8" rx="1.4" />
    </svg>
  );
}

/** 外链. */
export function IconExternalLinkFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M13.5 3H21v7.5h-3V8.1l-7.4 7.4-2.1-2.1L15.9 6h-2.4z" />
      <path d="M4 5h7v3H7v9h9v-4h3v7H4z" />
    </svg>
  );
}

/** 日历. */
export function IconCalendarFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3 6a2 2 0 0 1 2-2h1V2h2.5v2h7V2H18v2h1a2 2 0 0 1 2 2v3H3V6z" />
      <rect x="3" y="11" width="18" height="10" rx="2" />
    </svg>
  );
}

/** 收藏: 心形. */
export function IconHeartFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 21s-8.5-5.3-8.5-11A4.7 4.7 0 0 1 12 6.6 4.7 4.7 0 0 1 20.5 10c0 5.7-8.5 11-8.5 11z" />
    </svg>
  );
}

/** 网格视图: 四宫格. */
export function IconLayoutGridFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="3" y="3" width="8" height="8" rx="1.6" />
      <rect x="13" y="3" width="8" height="8" rx="1.6" />
      <rect x="3" y="13" width="8" height="8" rx="1.6" />
      <rect x="13" y="13" width="8" height="8" rx="1.6" />
    </svg>
  );
}

/** 列表/表格视图: 两条横排. */
export function IconTableFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="3" y="4.5" width="18" height="6" rx="1.6" />
      <rect x="3" y="13.5" width="18" height="6" rx="1.6" />
    </svg>
  );
}

/** 磁力链接. */
export function IconMagnetFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        fillRule="evenodd"
        d="M4 3h5v9a3 3 0 0 0 6 0V3h5v9a8 8 0 0 1-16 0V3zm2 4v2h3V7H6zm8 0v2h3V7h-3z"
      />
    </svg>
  );
}

/** 命令键. */
export function IconCommandFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M9 4a2.5 2.5 0 0 0 0 5h1V9H9a2.5 2.5 0 0 0 0 5h1v1H9a2.5 2.5 0 0 0 0 5 2.5 2.5 0 0 0 2.5-2.5V16h1v1.5A2.5 2.5 0 1 0 15 15h-1v-1h1a2.5 2.5 0 1 0 0-5h-1V9h1a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0-2.5 2.5V8h-1V6.5A2.5 2.5 0 0 0 9 4z" />
    </svg>
  );
}

/** 裁切: 剪刀. */
export function IconScissorsFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="6" cy="6" r="2.7" />
      <circle cx="6" cy="18" r="2.7" />
      <path d="M8.3 7.6 20 17.7l-1.6 1.9L7.1 9.4zM8.3 16.4l9.6-10.3 1.6 1.9L8.1 18.6z" />
    </svg>
  );
}

/** 立方体. */
export function IconCubeFilled(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 2l9 5-9 5-9-5z" opacity=".65" />
      <path d="M3 8v9l9 5v-9z" />
      <path d="M21 8v9l-9 5v-9z" opacity=".8" />
    </svg>
  );
}

/** Tabler 旧名别名: 调用方按原名换导入来源即可. */
export const IconUsers = UsersFilledIcon;
export const IconAdjustmentsHorizontalFilled = IconFilterFilled;
export const IconFolderOpenFilled = IconFolderFilled;
export const IconFoldersFilled = IconFolderFilled;
export const IconTagsFilled = IconTagFilled;
export const IconSendFilled = IconArrowRight;

/** 360 视角: 环绕轨道 + 中心球. */
export function IconView360(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 1.4c5.6 0 10.2 2.5 10.2 5.6 0 1.9-1.8 3.5-4.6 4.5v-2.7c1.6-.7 2.6-1.6 2.6-2.5 0-1.6-3.6-3-8.2-3s-8.2 1.4-8.2 3c0 .9 1 1.8 2.6 2.5v2.7C3.6 10.5 1.8 8.9 1.8 7 1.8 3.9 6.4 1.4 12 1.4Z" />
      <ellipse cx="12" cy="16.2" rx="3.4" ry="5.4" />
    </svg>
  );
}

/** 开锁: 锁梁右侧断开. */
export function IconLockOpen(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        fillRule="evenodd"
        d="M7 9.6V7a5 5 0 0 1 10 0h-2.6a2.4 2.4 0 0 0-4.8 0v2.6H19a2 2 0 0 1 2 2v7.4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7.4a2 2 0 0 1 2-2h2Zm5 4.2a1.9 1.9 0 0 1 1 3.52V20h-2v-2.68a1.9 1.9 0 0 1 1-3.52Z"
      />
    </svg>
  );
}

/** 六点拖拽把手. */
export function IconGripVertical(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="9.4" cy="5" r="1.5" />
      <circle cx="14.6" cy="5" r="1.5" />
      <circle cx="9.4" cy="12" r="1.5" />
      <circle cx="14.6" cy="12" r="1.5" />
      <circle cx="9.4" cy="19" r="1.5" />
      <circle cx="14.6" cy="19" r="1.5" />
    </svg>
  );
}

/** 表单: 两个错位的圆角块. */
export function IconForms(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="2.4" y="2.8" width="19.2" height="8" rx="2.2" />
      <rect x="2.4" y="13.2" width="13.2" height="8" rx="2.2" />
    </svg>
  );
}

/** 漏斗 + 斜杠: 无筛选. */
export function IconFilterOff(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M3.2 4.2a1.4 1.4 0 0 1 1.4-1.4h14.8a1.4 1.4 0 0 1 1.06 2.32l-5.66 6.5v6.4a1.4 1.4 0 0 1-.7 1.21l-3.2 1.9a1.4 1.4 0 0 1-2.14-1.2v-8.31L3.45 5.03a1.4 1.4 0 0 1-.25-.83Z" />
      <path d="M2.4 3 3.7 1.7l18.6 18.6-1.3 1.3L2.4 3Z" />
    </svg>
  );
}

/** 裁切: 两条 L 形交错. */
export function IconCrop(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M6.7 1.4h2.6v15.9h13.3v2.6H6.7V1.4Z" />
      <path d="M1.4 6.7h15.9v13.3h-2.6V9.3H1.4V6.7Z" />
    </svg>
  );
}

/** 展开到全屏: 两个对角箭头向外. */
export function IconArrowsDiagonal(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M14.2 2.4h7.4v7.4h-2.8V7.2l-4.7 4.7-2-2 4.7-4.7h-2.6V2.4Z" />
      <path d="M9.8 21.6H2.4v-7.4h2.8v2.6l4.7-4.7 2 2-4.7 4.7h2.6v2.8Z" />
    </svg>
  );
}

export function IconArrowsDiagonalMinimize(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M21.6 2.4v7.4h-7.4V7h2.6l-4.7-4.7 2-2 4.7 4.7V2.4h2.8Z" />
      <path d="M2.4 21.6v-7.4H9.8V17H7.2l4.7 4.7-2 2-4.7-4.7v2.6H2.4Z" />
    </svg>
  );
}

/** 撤回: 箭头绕回左侧. */
export function IconArrowBackUp(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M9.4 4.2 2.8 10.8l6.6 6.6v-4.4h5.2a5.8 5.8 0 0 0 5.8-5.8V5.4h-2.8v1.8a3 3 0 0 1-3 3H9.4V4.2Z" />
    </svg>
  );
}

/** 音量开. */
export function IconVolume(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M11.4 3.4 5.8 7.8H2.6v8.4h3.2l5.6 4.4V3.4Z" />
      <path d="M14.6 7.4a6.4 6.4 0 0 1 0 9.2l-1.9-1.9a3.8 3.8 0 0 0 0-5.4l1.9-1.9Z" />
      <path d="M17.8 4.2a10.8 10.8 0 0 1 0 15.6l-1.9-1.9a8.2 8.2 0 0 0 0-11.8l1.9-1.9Z" />
    </svg>
  );
}

/** 音量关. */
export function IconVolumeOff(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M11.4 3.4 5.8 7.8H2.6v8.4h3.2l5.6 4.4V3.4Z" />
      <path d="M14.4 8.6 16.3 6.7l1.9 1.9 1.9-1.9 1.9 1.9-1.9 1.9 1.9 1.9-1.9 1.9-1.9-1.9-1.9 1.9-1.9-1.9 1.9-1.9-1.9-1.9Z" />
    </svg>
  );
}

/** 上传: 向上箭头 + 底座. */
export function IconUpload(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 2.2 5.4 8.8h3.9v6.4h5.4V8.8h3.9L12 2.2Z" />
      <path d="M2.8 14.6h2.8v4.2h12.8v-4.2h2.8v7H2.8v-7Z" />
    </svg>
  );
}

/** 明暗: 圆盘一半实心. */
export function IconSunMoon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 2.2a9.8 9.8 0 1 0 0 19.6 9.8 9.8 0 0 0 0-19.6Zm0 2.8a7 7 0 0 1 0 14V5Z" />
    </svg>
  );
}

/** 扫描: 取景框 + 扫描线. */
export function IconScan(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        fillRule="evenodd"
        d="M4.6 2h14.8A2.6 2.6 0 0 1 22 4.6v14.8a2.6 2.6 0 0 1-2.6 2.6H4.6A2.6 2.6 0 0 1 2 19.4V4.6A2.6 2.6 0 0 1 4.6 2Zm0 2.6a.2.2 0 0 0-.2.2v14.4c0 .11.09.2.2.2h14.8a.2.2 0 0 0 .2-.2V4.8a.2.2 0 0 0-.2-.2H4.6Z"
      />
      <rect x="1" y="10.5" width="22" height="3" rx="1.5" />
    </svg>
  );
}

/** 插头 + 斜杠: 未接入. */
export function IconPlugOff(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M8.4 2.2h2.6v4.2h2V2.2h2.6v4.2h1.9v3.6a5.6 5.6 0 0 1-4.4 5.47V21h-2.2v-5.53A5.6 5.6 0 0 1 6.5 9.99V6.4h1.9V2.2Z" />
      <path d="M2.4 3 3.7 1.7l18.6 18.6-1.3 1.3L2.4 3Z" />
    </svg>
  );
}

/** 图钉 + 斜杠: 未固定. */
export function IconPinnedOff(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M14.4 2.2 21.8 9.6l-1.9 1.9-1.1-1.1-3.5 3.5-.6 4.4-1.8 1.8-3.3-3.3-4.6 4.6-1.5-1.5 4.6-4.6-3.3-3.3 1.8-1.8 4.4-.6 3.5-3.5-1.1-1.1 1.9-1.9Z" />
      <path d="M2.4 3 3.7 1.7l18.6 18.6-1.3 1.3L2.4 3Z" />
    </svg>
  );
}

/** 图片 + 斜杠: 无图. */
export function IconPhotoOff(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        fillRule="evenodd"
        d="M4 3.4h16a2 2 0 0 1 2 2v13.2a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5.4a2 2 0 0 1 2-2Zm8.2 4.2a2.1 2.1 0 1 0 0 4.2 2.1 2.1 0 0 0 0-4.2Zm5.4 11.4-4.1-5.2-2.6 3.1-1.9-2.3-3.6 4.4h12.2Z"
      />
      <path d="M2.4 3 3.7 1.7l18.6 18.6-1.3 1.3L2.4 3Z" />
    </svg>
  );
}

/** 减号. */
export function IconMinus(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="3.2" y="10.6" width="17.6" height="2.8" rx="1.4" />
    </svg>
  );
}

/** 气泡 + 加号: 新建对话. */
export function IconMessagePlus(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        fillRule="evenodd"
        d="M4.2 3h15.6A2.2 2.2 0 0 1 22 5.2v10.4a2.2 2.2 0 0 1-2.2 2.2h-6.4L8 22.2v-4.4H4.2A2.2 2.2 0 0 1 2 15.6V5.2A2.2 2.2 0 0 1 4.2 3ZM12 5.6a1.2 1.2 0 0 1 1.2 1.2v2.4h2.4a1.2 1.2 0 0 1 0 2.4h-2.4v2.4a1.2 1.2 0 0 1-2.4 0v-2.4H8.4a1.2 1.2 0 0 1 0-2.4h2.4V6.8A1.2 1.2 0 0 1 12 5.6Z"
      />
    </svg>
  );
}

/** 登出: 门 + 向外箭头. */
export function IconLogout(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M13 2.2h5.6a2 2 0 0 1 2 2v15.6a2 2 0 0 1-2 2H13v-2.6h5.6V4.8H13V2.2Z" />
      <path d="M2 10.7h11.6v2.6H2z" />
      <path d="M8.6 6.2 13.2 12l-4.6 5.8-1.9-1.6L9.7 12 6.7 7.8l1.9-1.6Z" />
    </svg>
  );
}

/** 列表 + 放大镜: 检索结果. */
export function IconListSearch(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M2.4 3.2h19.2a1.4 1.4 0 0 1 0 2.8H2.4a1.4 1.4 0 0 1 0-2.8Z" />
      <path d="M2.4 9.6h19.2a1.4 1.4 0 0 1 0 2.8H2.4a1.4 1.4 0 0 1 0-2.8Z" />
      <path d="M2.4 16h6.8a1.4 1.4 0 0 1 0 2.8H2.4a1.4 1.4 0 0 1 0-2.8Z" />
      <path
        fillRule="evenodd"
        d="M16.4 12.4a4.8 4.8 0 1 0 0 9.6 4.8 4.8 0 0 0 0-9.6Zm0 2.2a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 0 1 0-5.2Z"
      />
      <path d="m20.2 18.8 3.2 3.2-1.7 1.7-3.2-3.2 1.7-1.7Z" />
    </svg>
  );
}

/** 编号列表. */
export function IconListNumbers(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="2" y="3.2" width="3.6" height="3.6" rx="1.1" />
      <rect x="2" y="10.2" width="3.6" height="3.6" rx="1.1" />
      <rect x="2" y="17.2" width="3.6" height="3.6" rx="1.1" />
      <rect x="8.4" y="3.8" width="13.6" height="2.4" rx="1.2" />
      <rect x="8.4" y="10.8" width="13.6" height="2.4" rx="1.2" />
      <rect x="8.4" y="17.8" width="13.6" height="2.4" rx="1.2" />
    </svg>
  );
}

/** 合流: 两支汇入主干. */
export function IconGitMerge(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="6.6" cy="5" r="2.8" />
      <circle cx="6.6" cy="19" r="2.8" />
      <circle cx="17.4" cy="19" r="2.8" />
      <path d="M5.2 7.2h2.8v9.4h-.4c-.6-1.9-1.5-3.4-2.4-4.6V7.2Z" />
      <path d="M7.6 13.6c.9-2.6 3-4.2 5.9-4.2h1.1v2.8h-1.1c-1.7 0-2.6.8-3.1 2.1l-2.8-.7Z" />
    </svg>
  );
}

/** 文件 + 斜杠: 无文件. */
export function IconFileOff(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M5 2.4h7.6l6.4 6.4v12.8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4.4a2 2 0 0 1 2-2Zm6.4 1.9v5.1h5.1l-5.1-5.1Z" />
      <path d="M2.4 3 3.7 1.7l18.6 18.6-1.3 1.3L2.4 3Z" />
    </svg>
  );
}

/** 导入文件: 文件 + 向下箭头. */
export function IconFileImport(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M5 2.4h7.6l6.4 6.4v3.6h-2.8V9.4h-5.1V4.3H5a.2.2 0 0 0-.2.2v15.2c0 .11.09.2.2.2h6.4v2.8H5a2 2 0 0 1-2-2V4.4a2 2 0 0 1 2-2Z" />
      <path d="M17.4 12.4h2.6v4.3h3.1L19 21.4l-4.1-4.7h3.1v-4.3Z" />
    </svg>
  );
}

/** 数据库 + 斜杠: 无数据. */
export function IconDatabaseOff(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 1.8c4.5 0 8.2 1.4 8.2 3.1S16.5 8 12 8 3.8 6.6 3.8 4.9 7.5 1.8 12 1.8Z" />
      <path d="M3.8 6.9c1.5 1 4.6 1.6 8.2 1.6s6.7-.6 8.2-1.6v3.3c-1.6 1-4.6 1.6-8.2 1.6s-6.6-.6-8.2-1.6V6.9Z" />
      <path d="M3.8 12.4c1.5 1 4.6 1.6 8.2 1.6 1.3 0 2.5-.1 3.6-.3l2.6 2.6c-1.7.5-3.9.8-6.2.8-3.6 0-6.6-.6-8.2-1.6v-3.1Z" />
      <path d="M2.4 3 3.7 1.7l18.6 18.6-1.3 1.3L2.4 3Z" />
    </svg>
  );
}

/** 排序方向: 上下双箭头. */
export function IconArrowsSort(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M7.2 2.6 11.8 8.4H2.6L7.2 2.6Z" />
      <rect x="5.9" y="9.2" width="2.6" height="11.4" rx="1.3" />
      <path d="M16.8 21.4 12.2 15.6h9.2l-4.6 5.8Z" />
      <rect x="15.5" y="3.4" width="2.6" height="11.4" rx="1.3" />
    </svg>
  );
}

/** 归档 + 斜杠: 未归档. */
export function IconArchiveOff(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M2.4 3.4h19.2v4.4H2.4V3.4Z" />
      <path d="M3.6 9h16.8v11.6a1 1 0 0 1-1 1H4.6a1 1 0 0 1-1-1V9Zm5.6 3.2v2.4h5.6v-2.4H9.2Z" />
      <path d="M2.4 3 3.7 1.7l18.6 18.6-1.3 1.3L2.4 3Z" />
    </svg>
  );
}

/** 男性: 圆 + 右上箭头. */
export function IconGenderMale(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="9.4" cy="14.6" r="6" />
      <path d="M15.4 2.2h6.4v6.4h-2.8V6.9l-4.3 4.3-1.8-1.8 4.3-4.3h-1.8V2.2Z" />
    </svg>
  );
}

/** 女性: 圆 + 下方十字. */
export function IconGenderFemale(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="8.6" r="6.2" />
      <rect x="10.7" y="14.2" width="2.6" height="8" rx="1.3" />
      <rect x="7.2" y="16.8" width="9.6" height="2.6" rx="1.3" />
    </svg>
  );
}

/** 升降序选择器: 一对三角. */
export function IconSelector(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 2.4 17.6 8.4H6.4L12 2.4Z" />
      <path d="M12 21.6 6.4 15.6h11.2L12 21.6Z" />
    </svg>
  );
}

/** 大脑: 左右两叶, 中间一道缝. */
export function IconBrain(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M11.3 1.8a3.4 3.4 0 0 0-3.3 2.6A3.1 3.1 0 0 0 5.6 7.2 3.2 3.2 0 0 0 4.2 12a3.3 3.3 0 0 0 1.5 4.6 3.2 3.2 0 0 0 2.6 4.4 3.2 3.2 0 0 0 3 1.2V1.8Z" />
      <path d="M12.7 1.8a3.4 3.4 0 0 1 3.3 2.6 3.1 3.1 0 0 1 2.4 2.8 3.2 3.2 0 0 1 1.4 4.8 3.3 3.3 0 0 1-1.5 4.6 3.2 3.2 0 0 1-2.6 4.4 3.2 3.2 0 0 1-3 1.2V1.8Z" />
    </svg>
  );
}

/** 眼睛 + 斜杠: 隐藏. */
export function IconEyeOff(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        fillRule="evenodd"
        d="M12 3.4c4.9 0 9 3.1 10.6 7.6l.2.6-.2.6C21 16.7 16.9 19.8 12 19.8S3 16.7 1.4 12.2l-.2-.6.2-.6C3 6.5 7.1 3.4 12 3.4Zm0 3.6a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z"
      />
      <path d="M2.4 3 3.7 1.7l18.6 18.6-1.3 1.3L2.4 3Z" />
    </svg>
  );
}

/** 数据库 + 向下箭头: 缓存写入. */
export function IconDatabaseImport(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M10.2 1.8c4.4 0 8 1.4 8 3.1v2.4c-1.6 1-4.6 1.6-8 1.6S3.8 8.3 3.8 7.3V4.9c0-1.7 2-3.1 6.4-3.1Z" />
      <path d="M3.8 9.3c1.5 1 4.4 1.6 6.4 1.6v2.6c-2.6 0-5-.5-6.4-1.4V9.3Z" />
      <path d="M18.2 8.6c-1.4.8-3.4 1.2-5.2 1.3v2.6c2.1-.1 4.1-.5 5.2-1.2V8.6Z" />
      <path d="M13 13.4h2.6v3.9h3l-4.3 4.5-4.3-4.5h3v-3.9Z" />
    </svg>
  );
}

/** 数据库 + 向上箭头: 缓存读出. */
export function IconDatabaseExport(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M10.2 1.8c4.4 0 8 1.4 8 3.1v2.4c-1.6 1-4.6 1.6-8 1.6S3.8 8.3 3.8 7.3V4.9c0-1.7 2-3.1 6.4-3.1Z" />
      <path d="M3.8 9.3c1.5 1 4.4 1.6 6.4 1.6v2.6c-2.6 0-5-.5-6.4-1.4V9.3Z" />
      <path d="M18.2 8.6c-1.4.8-3.4 1.2-5.2 1.3v2.6c2.1-.1 4.1-.5 5.2-1.2V8.6Z" />
      <path d="M15.6 21.8h-2.6v-3.9h-3l4.3-4.5 4.3 4.5h-3v3.9Z" />
    </svg>
  );
}

/** 百分比: 两点加斜杠. */
export function IconPercentage(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="6.6" cy="6.6" r="3.4" />
      <circle cx="17.4" cy="17.4" r="3.4" />
      <path d="M18.9 2.6 21 4.7 5.1 20.6 3 18.5 18.9 2.6Z" />
    </svg>
  );
}

/** 循环: 两段箭头首尾相接. */
export function IconRepeat(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4.6 4.4h10.2V1.2l5.2 4.4-5.2 4.4V6.8H6.9v4.6H4.6V4.4Z" />
      <path d="M19.4 19.6H9.2v3.2L4 18.4l5.2-4.4v3.2h7.9v-4.6h2.3v7Z" />
    </svg>
  );
}
