import {
  ActionIcon,
  Box,
  Burger,
  Drawer,
  Group,
  Menu,
  Stack,
  TextInput,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import { useDisclosure, useMediaQuery } from "@mantine/hooks";
import {
  IconBrandGithubFilled,
  IconDeviceMobileFilled,
  IconSunFilled,
  type Icon,
} from "@tabler/icons-react";
import { Link, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import type { ParseKeys } from "i18next";
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import classes from "@/components/layout/app-shell.module.css";
import {
  IconBookFilled,
  IconBookmarkFilled,
  IconClockFilled,
  IconFileFilled,
  IconFolderFilled,
  IconLayersFilled,
  IconListFilled,
  IconMoonFilled,
  IconMovieFilled,
  IconPuzzleFilled,
  IconSearchFilled,
  IconSettingsFilled,
  IconSparklesFilled,
  IconSunMoon,
  IconTagFilled,
  IconWorldFilled,
  RssFilledIcon,
  UsersFilledIcon,
} from "@/components/icons/solid";
import { VersionMenu } from "@/components/layout/version-menu";
import { APP_NAME, GITHUB_URL } from "@/lib/app";
import { navItemClick } from "@/lib/nav-defaults";
import { shellEnvironment } from "@/lib/shell";
import { useConnectionStore } from "@/stores/connection";
import { useUIStore } from "@/stores/ui";

type CommonKey = ParseKeys<"common">;

/** 侧栏条目的字面量目标: 交给 Link 的类型收窄, 不把路径退化成 string. */
type NavTo =
  | "/"
  | "/meta"
  | "/actors"
  | "/catalog"
  | "/feeds"
  | "/saved-queries"
  | "/libraries"
  | "/plugins"
  | "/feeds/sources"
  | "/manual"
  | "/tasks"
  | "/schedules"
  | "/logs"
  | "/network";

interface NavItem {
  to: NavTo;
  labelKey: CommonKey;
  icon: Icon;
  end?: boolean;
}

interface NavGroup {
  key: string;
  labelKey: CommonKey;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    key: "browse",
    labelKey: "nav.groups.browse",
    items: [
      { to: "/", labelKey: "nav.agent", icon: IconSparklesFilled },
      { to: "/meta", labelKey: "nav.meta", icon: IconMovieFilled },
      { to: "/actors", labelKey: "nav.actors", icon: UsersFilledIcon },
      { to: "/catalog", labelKey: "nav.catalog", icon: IconTagFilled },
      { to: "/feeds", labelKey: "nav.feeds", icon: RssFilledIcon, end: true },
      { to: "/saved-queries", labelKey: "nav.savedQueries", icon: IconBookmarkFilled },
    ],
  },
  {
    key: "manage",
    labelKey: "nav.groups.manage",
    items: [
      { to: "/libraries", labelKey: "nav.libraries", icon: IconFolderFilled },
      { to: "/plugins", labelKey: "nav.plugins", icon: IconPuzzleFilled },
      { to: "/feeds/sources", labelKey: "nav.feedSources", icon: IconLayersFilled },
      { to: "/manual", labelKey: "nav.manual", icon: IconBookFilled },
    ],
  },
  {
    key: "ops",
    labelKey: "nav.groups.ops",
    items: [
      { to: "/tasks", labelKey: "nav.tasks", icon: IconListFilled },
      { to: "/schedules", labelKey: "nav.schedules", icon: IconClockFilled },
      { to: "/logs", labelKey: "nav.logs", icon: IconFileFilled },
      { to: "/network", labelKey: "nav.networkCheck", icon: IconWorldFilled },
    ],
  },
];

function isNavActive(pathname: string, to: string, end = false): boolean {
  if (to === "/") return pathname === "/";
  if (end) return pathname === to || pathname === `${to}/`;
  return pathname === to || pathname.startsWith(`${to}/`);
}

/**
 * 侧栏 / 抽屉 / 底部 tab 共用的导航条目.
 *
 * 列表条目携带该页的默认参数: 入口地址不残留搜索词、页码与 agent 深链 (理由见 lib/nav-defaults.ts).
 * 路由参数类型各不相同, 因此按 `to` 分支给字面量目标.
 */
function NavItemLink({
  item,
  onNavigate,
  compact = false,
}: {
  item: NavItem;
  onNavigate?: () => void;
  compact?: boolean;
}) {
  const { t } = useTranslation("common");
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const listDefaults = useUIStore((state) => state.listDefaults);
  const Icon = item.icon;
  const label = t(item.labelKey);
  const active = isNavActive(pathname, item.to, item.end);

  const shared = {
    className: classes.navItem,
    "data-active": active || undefined,
    "data-label": label,
    "aria-label": label,
    onClick: onNavigate,
  };

  if (compact) {
    return (
      <Link
        to={item.to}
        {...shared}
        activeOptions={item.end ? { exact: true, includeSearch: false } : undefined}
      >
        <Icon size={17} />
      </Link>
    );
  }

  if (item.to === "/meta") {
    return (
      <Link
        to="/meta"
        {...shared}
        onClick={(event) =>
          navItemClick(
            event,
            onNavigate,
            () => void navigate({ to: "/meta", search: listDefaults.meta ?? {} }),
          )
        }
      >
        <Icon size={17} />
        <span>{label}</span>
      </Link>
    );
  }
  if (item.to === "/actors") {
    return (
      <Link
        to="/actors"
        {...shared}
        onClick={(event) =>
          navItemClick(
            event,
            onNavigate,
            () => void navigate({ to: "/actors", search: listDefaults.actors ?? {} }),
          )
        }
      >
        <Icon size={17} />
        <span>{label}</span>
      </Link>
    );
  }
  if (item.to === "/feeds") {
    return (
      <Link
        to="/feeds"
        {...shared}
        onClick={(event) =>
          navItemClick(
            event,
            onNavigate,
            () => void navigate({ to: "/feeds", search: listDefaults.feeds ?? {} }),
          )
        }
        activeOptions={{ exact: true, includeSearch: false }}
      >
        <Icon size={17} />
        <span>{label}</span>
      </Link>
    );
  }
  return (
    <Link
      to={item.to}
      {...shared}
      activeOptions={item.end ? { exact: true, includeSearch: false } : undefined}
    >
      <Icon size={17} />
      <span>{label}</span>
    </Link>
  );
}

/** 顶栏右侧: 主题 + 设置菜单. 语言、客户端设置与仓库入口收进菜单, 不给顶栏堆一排图标. */
function TopRightActions({ shellAvailable }: { shellAvailable: boolean }) {
  const { t, i18n } = useTranslation("common");
  const theme = useUIStore((s) => s.theme);
  const setTheme = useUIStore((s) => s.setTheme);
  const setLanguage = useUIStore((s) => s.setLanguage);
  const navigate = useNavigate();
  const nextTheme = theme === "light" ? "dark" : theme === "dark" ? "auto" : "light";
  const themeIcon =
    theme === "light" ? (
      <IconSunFilled size={17} />
    ) : theme === "dark" ? (
      <IconMoonFilled size={17} />
    ) : (
      <IconSunMoon size={17} />
    );

  return (
    <>
      <Tooltip label={t(`theme.${theme}`)}>
        <ActionIcon
          variant="subtle"
          color="gray"
          size={32}
          onClick={() => setTheme(nextTheme)}
          aria-label={t(`theme.${theme}`)}
        >
          {themeIcon}
        </ActionIcon>
      </Tooltip>
      <Menu position="bottom-end" shadow="md" width={200}>
        <Menu.Target>
          <ActionIcon variant="subtle" color="gray" size={32} aria-label={t("nav.settings")}>
            <IconSettingsFilled size={17} />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Item
            leftSection={<IconSettingsFilled size={15} />}
            onClick={() => void navigate({ to: "/settings" })}
          >
            {t("nav.settings")}
          </Menu.Item>
          {shellAvailable && (
            <Menu.Item
              leftSection={<IconDeviceMobileFilled size={15} />}
              onClick={() => void navigate({ to: "/client" })}
            >
              {t("nav.client")}
            </Menu.Item>
          )}
          <Menu.Divider />
          <Menu.Label>{t("language.label")}</Menu.Label>
          <Menu.Item
            onClick={() => {
              setLanguage("zh-CN");
              void i18n.changeLanguage("zh-CN");
            }}
          >
            {t("language.zh-CN")}
          </Menu.Item>
          <Menu.Item
            onClick={() => {
              setLanguage("en");
              void i18n.changeLanguage("en");
            }}
          >
            {t("language.en")}
          </Menu.Item>
          <Menu.Divider />
          <Menu.Item
            component="a"
            href={GITHUB_URL}
            target="_blank"
            rel="noreferrer"
            leftSection={<IconBrandGithubFilled size={15} />}
          >
            {t("about.github")}
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>
    </>
  );
}

function GithubLink({ className }: { className?: string }) {
  const { t } = useTranslation("common");

  return (
    <Tooltip label={t("about.github")}>
      <ActionIcon
        component="a"
        href={GITHUB_URL}
        target="_blank"
        rel="noreferrer"
        variant="subtle"
        color="gray"
        size={32}
        className={className}
        aria-label={t("about.github")}
      >
        <IconBrandGithubFilled size={17} />
      </ActionIcon>
    </Tooltip>
  );
}

function SidebarStatus() {
  const status = useConnectionStore((s) => s.status);
  const { t } = useTranslation("common");
  const label =
    status === "connected"
      ? t("status.connected")
      : status === "reconnecting"
        ? t("status.reconnecting")
        : t("status.disconnected");

  return (
    <div className={classes.statusCard}>
      <div className={classes.statusLine}>
        <span className={classes.dot} data-status={status} />
        <b>{label}</b>
      </div>
      <div className={classes.statusSub}>
        <span>{t("nav.groups.ops")}</span>
        <span>WebSocket</span>
      </div>
    </div>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useTranslation("common");
  return (
    <>
      <div className={classes.brand}>
        <img className={classes.brandMark} src="/favicon.svg" alt="" aria-hidden />
        <Link to="/" className={classes.brandName} onClick={onNavigate}>
          {APP_NAME}
        </Link>
        <span className={classes.brandVersion}>
          <VersionMenu className={classes.brandVer} />
        </span>
      </div>
      <nav className={classes.nav}>
        {NAV_GROUPS.map((group) => (
          <div key={group.key} className={classes.navGroup}>
            <div className={classes.navLabel}>{t(group.labelKey)}</div>
            {group.items.map((item) => (
              <NavItemLink key={item.to} item={item} onNavigate={onNavigate} />
            ))}
          </div>
        ))}
      </nav>
      <div className={classes.sidebarFoot}>
        <SidebarStatus />
      </div>
    </>
  );
}

/**
 * 滚动驱动的顶栏毛玻璃: 只跟随页面本身的滚动.
 *
 * 钉高页面 (任务 / 日志 / 智能体等) 的滚动发生在内容区内部, 内容是整块上下移动而非从栏下穿过,
 * 顶栏背后始终是页面标头; 跟内部滚动会让静止的标头凭空变模糊, 因此不接入这些容器.
 */
function useTopbarFade(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    let frame = 0;
    let last = -1;
    const publish = (value: number) => {
      if (value === last) return;
      last = value;
      ref.current?.style.setProperty("--tb", value.toFixed(3));
    };
    const measure = () => publish(Math.max(0, Math.min(1, window.scrollY / 140)));
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, [ref]);
}

function HeaderSearch() {
  const { t } = useTranslation("metadata");
  const navigate = useNavigate();
  const [value, setValue] = useState("");

  return (
    <Box
      component="form"
      className={classes.searchForm}
      onSubmit={(e) => {
        e.preventDefault();
        const q = value.trim();
        setValue("");
        void navigate({ to: "/meta", search: { q: q || undefined } });
      }}
    >
      <TextInput
        value={value}
        onChange={(e) => setValue(e.currentTarget.value)}
        placeholder={t("search.placeholder")}
        leftSection={<IconSearchFilled size={15} />}
        rightSection={<span className={classes.searchKbd}>⌘ K</span>}
        rightSectionWidth={46}
        classNames={{ input: classes.searchInput }}
        aria-label={t("search.placeholder")}
      />
    </Box>
  );
}

function BottomTabs({ onMore }: { onMore: () => void }) {
  const { pathname } = useLocation();
  const { t } = useTranslation("common");
  const items: { to: NavTo; labelKey: CommonKey; icon: Icon }[] = [
    { to: "/", labelKey: "nav.agent", icon: IconSparklesFilled },
    { to: "/meta", labelKey: "nav.meta", icon: IconMovieFilled },
    { to: "/actors", labelKey: "nav.actors", icon: UsersFilledIcon },
  ];

  return (
    <nav className={classes.tabbar} aria-label={t("nav.groups.browse")}>
      {items.map((item) => {
        const Icon = item.icon;
        const active = isNavActive(pathname, item.to);
        return (
          <Link
            key={item.to}
            to={item.to}
            className={classes.tabItem}
            data-active={active || undefined}
            aria-label={t(item.labelKey)}
          >
            <Icon size={19} />
            <span>{t(item.labelKey)}</span>
          </Link>
        );
      })}
      <UnstyledButton className={classes.tabItem} onClick={onMore}>
        <IconTagFilled size={19} />
        <span>{t("nav.groups.manage")}</span>
      </UnstyledButton>
    </nav>
  );
}

export function AppShellLayout(): ReactNode {
  const { t } = useTranslation("common");
  const [mobileOpened, { toggle: toggleMobile, close: closeMobile }] = useDisclosure(false);
  const drawerOpen = useDisclosure(false);
  const rail = useMediaQuery("(max-width: 1200px)");
  const mobile = useMediaQuery("(max-width: 767px)");
  const shell = shellEnvironment();
  const topbarRef = useRef<HTMLElement>(null);
  useTopbarFade(topbarRef);

  // 图标栏模式下条目只留图标, 文字浮层由 CSS (data-label) 渲染, 不给每个条目挂一份 Tooltip.
  const compact = rail && !mobile;

  return (
    <>
      <div className={classes.shell} style={{ "--tb": 0 } as CSSProperties}>
        <aside className={classes.sidebar}>
          <div className={classes.sidebarPanel}>
            <SidebarContent />
          </div>
        </aside>

        <div className={classes.stage}>
          <header ref={topbarRef} className={classes.topbar}>
            <span className={classes.topbarFade} aria-hidden />
            <Burger
              opened={mobileOpened}
              onClick={() => (mobile ? toggleMobile() : drawerOpen[1].open())}
              className={classes.burger}
              size="sm"
              aria-label={t("nav.groups.browse")}
            />
            <Link to="/" className={classes.mobileBrand}>
              <img src="/favicon.svg" alt="" aria-hidden />
              {APP_NAME}
            </Link>
            <HeaderSearch />
            <div className={classes.topRight}>
              <span className={classes.mobileSearch}>
                <ActionIcon
                  component={Link}
                  to="/meta"
                  variant="subtle"
                  color="gray"
                  size={32}
                  aria-label={t("nav.meta")}
                >
                  <IconSearchFilled size={17} />
                </ActionIcon>
              </span>
              <TopRightActions shellAvailable={shell != null} />
            </div>
          </header>

          <main className={classes.main}>
            <Outlet />
          </main>
        </div>
      </div>

      <Drawer
        opened={mobileOpened}
        onClose={closeMobile}
        position="left"
        size={280}
        title={APP_NAME}
        hiddenFrom="md"
      >
        <Stack gap={0} h="100%">
          <nav className={classes.nav} style={{ flex: 1 }}>
            {NAV_GROUPS.map((group) => (
              <div key={group.key} className={classes.navGroup}>
                <div className={classes.navLabel}>{t(group.labelKey)}</div>
                {group.items.map((item) => (
                  <NavItemLink
                    key={item.to}
                    item={item}
                    onNavigate={closeMobile}
                    compact={compact}
                  />
                ))}
              </div>
            ))}
          </nav>
          <Group gap="xs" pt="sm">
            <VersionMenu />
            <Box ml="auto">
              <GithubLink />
            </Box>
          </Group>
        </Stack>
      </Drawer>

      <BottomTabs onMore={drawerOpen[1].open} />
      <Drawer
        opened={drawerOpen[0]}
        onClose={drawerOpen[1].close}
        position="left"
        size={280}
        title={APP_NAME}
      >
        <SidebarContent onNavigate={drawerOpen[1].close} />
      </Drawer>
    </>
  );
}
