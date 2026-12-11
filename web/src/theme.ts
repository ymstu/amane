import {
  Badge,
  Button,
  Card,
  Drawer,
  Menu,
  Modal,
  NavLink,
  Paper,
  SegmentedControl,
  Switch,
  Table,
  Tabs,
  TextInput,
  Tooltip,
  createTheme,
  type MantineColorsTuple,
  type MantineThemeOverride,
} from "@mantine/core";

/** 主色光源: 只承担可操作 / 已选中 / 进行中三类含义. 6 即 `#4F8DFF`. */
const brand: MantineColorsTuple = [
  "#eef4ff",
  "#dbe8ff",
  "#b9d2ff",
  "#93b9ff",
  "#6f9fff",
  "#5b96ff",
  "#4f8dff",
  "#3a78e8",
  "#2f6bdd",
  "#2457b8",
];

/** 中性深空灰基座, 不偏蓝; 同时承载 Mantine 的 body / default / border / dimmed. */
const neutral: MantineColorsTuple = [
  "#f0f0f2",
  "#dedee2",
  "#a9a9b0",
  "#6f6f77",
  "#2a2a2e",
  "#212125",
  "#19191c",
  "#0a0a0b",
  "#101012",
  "#060607",
];

const gray: MantineColorsTuple = [
  "#f4f4f5",
  "#e4e4e7",
  "#d4d4d8",
  "#a9a9b0",
  "#8a8a92",
  "#6f6f77",
  "#52525a",
  "#3f3f46",
  "#2a2a2e",
  "#18181b",
];

export const theme = createTheme({
  primaryColor: "brand",
  primaryShade: 6,
  colors: { brand, dark: neutral, gray },
  fontFamily: '"IBM Plex Sans", "PingFang SC", "Noto Sans SC", "Segoe UI", sans-serif',
  fontFamilyMonospace: '"IBM Plex Mono", "SFMono-Regular", "JetBrains Mono", monospace',
  defaultRadius: "md",
  radius: {
    xs: "4px",
    sm: "6px",
    md: "9px",
    lg: "12px",
    xl: "16px",
  },
  headings: {
    fontFamily: '"Space Grotesk", "IBM Plex Sans", "PingFang SC", "Noto Sans SC", sans-serif',
    fontWeight: "600",
  },
  components: {
    Button: Button.extend({
      defaultProps: { radius: 8 },
      // 尺寸对齐设计稿 .btn / .btn.sm: 34px/12.5px 与 28px/11.5px.
      vars: (_theme, props) => {
        const small =
          props.size === "xs" || props.size === "compact-xs" || props.size === "compact-sm";
        return {
          root: {
            "--button-height-sm": "34px",
            "--button-padding-x-sm": "13px",
            "--button-radius-sm": "8px",
            "--button-height-xs": "28px",
            "--button-padding-x-xs": "10px",
            "--button-radius-xs": "7px",
            "--button-height-compact-sm": "28px",
            "--button-padding-x-compact-sm": "10px",
            "--button-height-compact-xs": "24px",
            "--button-padding-x-compact-xs": "8px",
            "--button-fz": small ? "11.5px" : "12.5px",
          },
        };
      },
      styles: {
        root: {
          fontWeight: 500,
          letterSpacing: "0.01em",
          transition: "filter 140ms ease-out, transform 140ms ease-out",
        },
      },
    }),

    Drawer: Drawer.extend({
      styles: {
        // 抽屉的定位容器贴住视觉视口: 上沿取 --amane-vv-top, 高度取 --amane-vvh (理由见 docs/dev/frontend.md).
        inner: { top: "var(--amane-vv-top)", bottom: "auto", height: "var(--amane-vvh)" },
        content: { background: "var(--am-surface)" },
      },
    }),
    Paper: Paper.extend({
      styles: {
        root: {
          background: "var(--am-panel)",
          borderColor: "var(--am-border-soft)",
        },
      },
    }),
    Card: Card.extend({
      styles: {
        root: { background: "var(--am-panel)", borderColor: "var(--am-border-soft)" },
      },
    }),
    Badge: Badge.extend({
      defaultProps: { radius: "xs", tt: "none" },
      styles: {
        root: { fontFamily: "var(--mantine-font-family-monospace)", fontWeight: 500 },
      },
    }),
    TextInput: TextInput.extend({
      styles: {
        input: {
          background: "var(--am-surface)",
          borderColor: "var(--am-border)",
          fontSize: 12.5,
        },
      },
    }),
    Table: Table.extend({
      // 对齐设计稿 .grid-table: 表头 9px/.08em/10px-16px, 单元格 11.5px/11px-16px.
      styles: {
        th: {
          fontFamily: "var(--mantine-font-family-monospace)",
          fontSize: 9,
          fontWeight: 500,
          letterSpacing: ".08em",
          textTransform: "uppercase",
          color: "var(--am-text-3)",
          background: "rgba(255, 255, 255, 0.012)",
          paddingTop: 10,
          paddingBottom: 10,
          paddingInline: 16,
        },
        td: {
          borderColor: "rgba(30, 30, 33, 0.7)",
          fontSize: 11.5,
          paddingTop: 11,
          paddingBottom: 11,
          paddingInline: 16,
        },
        tr: { borderColor: "var(--am-border-soft)" },
      },
    }),
    Switch: Switch.extend({
      // 对齐设计稿 .switch: 深色轨道 + 细描边, 选中时轨道半透明蓝、滑块实蓝并发光.
      defaultProps: { withThumbIndicator: false },
      classNames: { track: "am-switch-track", thumb: "am-switch-thumb" },
    }),
    NavLink: NavLink.extend({
      styles: {
        root: {
          height: 36,
          borderRadius: "var(--mantine-radius-md)",
          fontSize: 13,
          fontWeight: 450,
          color: "var(--am-text-2)",
        },
      },
    }),
    Menu: Menu.extend({
      styles: {
        dropdown: {
          background: "var(--am-surface)",
          borderColor: "var(--am-border)",
          boxShadow: "var(--am-float-shadow)",
        },
        item: { fontSize: 12.5 },
      },
    }),
    Modal: Modal.extend({
      styles: {
        content: { background: "var(--am-surface)", border: "1px solid var(--am-border)" },
        header: { background: "transparent" },
      },
    }),
    Tooltip: Tooltip.extend({
      defaultProps: { radius: "sm" },
      styles: {
        tooltip: { background: "var(--am-surface-2)", border: "1px solid var(--am-border)" },
      },
    }),
    SegmentedControl: SegmentedControl.extend({
      defaultProps: { radius: "md" },
      styles: {
        root: { background: "var(--am-surface)", border: "1px solid var(--am-border)" },
        indicator: { background: "var(--am-surface-3)" },
        label: { fontSize: 11.5, color: "var(--am-text-3)" },
      },
    }),
    Tabs: Tabs.extend({
      styles: {
        list: { borderColor: "var(--am-border-soft)" },
        tab: { fontSize: 13 },
      },
    }),
  },
}) satisfies MantineThemeOverride;
