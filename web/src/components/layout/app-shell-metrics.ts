/** 顶栏高度; 页面不得另行书写该数值. */
export const APP_SHELL_HEADER_HEIGHT = 64;

/**
 * 内容区高度: 视口高度扣掉顶栏与内容区上下 padding.
 *
 * 取值来自 global.css 的 `--am-shell-main-height`: 断点不同 (侧栏图标化、移动端底栏) 时 padding
 * 与顶栏高都会变, 这层换算必须留在 CSS 媒体查询里, 不能在 TS 里写死一份像素值.
 */
export const APP_SHELL_MAIN_HEIGHT = "var(--am-shell-main-height)" as const;
