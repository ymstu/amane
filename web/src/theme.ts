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
  fontFamily:
    '"IBM Plex Sans", "Noto Sans SC", "PingFang SC", "Segoe UI", system-ui, -apple-system, sans-serif',
  fontFamilyMonospace: '"IBM Plex Mono", "JetBrains Mono", ui-monospace, monospace',
  defaultRadius: "md",
  radius: {
    xs: "4px",
    sm: "6px",
    md: "9px",
    lg: "12px",
    xl: "16px",
  },
  headings: {
    fontFamily:
      '"Space Grotesk", "IBM Plex Sans", "Noto Sans SC", "PingFang SC", system-ui, sans-serif',
    fontWeight: "600",
  },
  components: {
    Button: Button.extend({
      defaultProps: { radius: "md" },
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
          background: "linear-gradient(180deg, #17171a 0%, #131315 100%)",
          borderColor: "var(--am-border-soft)",
        },
      },
    }),
    Card: Card.extend({
      styles: {
        root: { background: "var(--am-surface)", borderColor: "var(--am-border-soft)" },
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
      styles: {
        th: {
          fontFamily: "var(--mantine-font-family-monospace)",
          fontSize: 9.5,
          fontWeight: 500,
          letterSpacing: ".12em",
          textTransform: "uppercase",
          color: "var(--am-text-3)",
          paddingTop: 8,
          paddingBottom: 8,
        },
        td: { borderColor: "var(--am-border-soft)", paddingTop: 7, paddingBottom: 7 },
        tr: { borderColor: "var(--am-border-soft)" },
      },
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
          boxShadow: "0 18px 44px rgba(0,0,0,.55)",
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
