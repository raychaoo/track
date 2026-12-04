/**
 * giscus 主题。
 *
 * iframe 里读不到站点的 CSS 变量，只能把颜色写死传进去。giscus 会把这个值直接塞进
 * iframe 的 `<link href>`，所以：
 *  - 不能用本站相对路径（会相对 giscus.app 解析）；
 *  - 也不能用 http://localhost:port/... —— 浏览器会拦「公网页面 → 回环地址」的子资源，
 *    本地开发时样式会静默失效（onload 照样触发，但规则不生效）。
 * 因此这里编码成 data: URL：本地和线上都一定生效，也省掉一次请求。
 */

const LIGHT = `
main {
  color-scheme: light;
  --color-canvas-default: #ffffff;
  --color-canvas-overlay: #ffffff;
  --color-canvas-subtle: #f1ece6;
  --color-canvas-inset: #f1ece6;
  --color-fg-default: #17130f;
  --color-fg-muted: #5f5750;
  --color-fg-subtle: #6f7c96;
  --color-border-default: rgba(23, 19, 15, 0.12);
  --color-border-muted: rgba(23, 19, 15, 0.08);
  --color-neutral-muted: rgba(23, 19, 15, 0.06);
  --color-neutral-subtle: rgba(23, 19, 15, 0.04);
  --color-accent-fg: #d93a00;
  --color-accent-emphasis: #fc4c02;
  --color-accent-muted: rgba(252, 76, 2, 0.35);
  --color-accent-subtle: rgba(252, 76, 2, 0.12);
  --color-btn-text: #17130f;
  --color-btn-bg: #ffffff;
  --color-btn-border: rgba(23, 19, 15, 0.14);
  --color-btn-hover-bg: #f1ece6;
  --color-btn-hover-border: rgba(23, 19, 15, 0.2);
  --color-btn-active-bg: #e3e9f8;
  --color-btn-selected-bg: #e3e9f8;
  --color-btn-primary-text: #ffffff;
  --color-btn-primary-bg: #fc4c02;
  --color-btn-primary-border: rgba(169, 78, 43, 0.45);
  --color-btn-primary-hover-bg: #d93a00;
  --color-btn-primary-hover-border: rgba(169, 78, 43, 0.55);
  --color-btn-primary-selected-bg: #182aa8;
  --color-primer-shadow-focus: 0 0 0 3px rgba(252, 76, 2, 0.35);
  --color-primer-border-active: #fc4c02;
  font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI',
    'PingFang SC', 'Microsoft YaHei', sans-serif;
  font-size: 13px;
  line-height: 1.6;
  background: transparent;
}
.gsc-comment-box,
.gsc-comment-box-tabs,
.gsc-comment-box-bottom,
.gsc-comment-box-textarea,
.gsc-comment-box-textarea-extras,
.gsc-reply-box,
.gsc-comment,
.gsc-timeline-item { border-color: rgba(23, 19, 15, 0.12) !important; }
.gsc-comment-box {
  border-radius: 18px !important;
  box-shadow: none !important;
  overflow: hidden;
}
.gsc-comment-box-tabs {
  border-radius: 0 !important;
  background: #f1ece6 !important;
  padding: 2px 0 6px !important;
}
.gsc-comment-box-tabs > div { margin: 6px 10px !important; display: flex; gap: 4px; }
.gsc-comment-box-tabs button {
  border: 1px solid transparent !important;
  border-radius: 999px !important;
  background: transparent !important;
  color: #5f5750 !important;
  padding: 3px 14px !important;
  font-size: 11.5px !important;
  font-weight: 600 !important;
  line-height: 1.5 !important;
  box-shadow: none !important;
}
.gsc-comment-box-tabs button.color-text-primary,
.gsc-comment-box-tabs button[class*='color-bg-canvas'] {
  background: #ffffff !important;
  border-color: rgba(23, 19, 15, 0.12) !important;
  color: #17130f !important;
  box-shadow: 0 1px 2px rgba(23, 19, 15, 0.05) !important;
}
.gsc-comment-box-md-toolbar { border: none !important; background: transparent !important; box-shadow: none !important; }
.gsc-toolbar-item { color: #6f7c96 !important; border-radius: 8px !important; }
.gsc-comment-box-write .gsc-comment-box-textarea,
.gsc-comment-box-write textarea {
  background: #ffffff !important;
  border: 1px solid rgba(23, 19, 15, 0.1) !important;
  border-radius: 14px !important;
  color: #17130f !important;
  font-size: 12.5px !important;
  line-height: 1.7 !important;
  padding: 10px 12px !important;
}
/* giscus 自带的 .form-control:focus 会同时上「橙色边框 + 2px 橙色外圈」，太抢眼；
 * 另外 .gsc-comment-box-write:focus-within 还会再套一圈 2px accent 光晕，
 * 叠起来就是双层描边。这里只保留 1px 品牌色描边，光晕全部去掉。 */
.gsc-comment-box-write,
.gsc-comment-box-write:focus-within,
.gsc-comment-box-main,
.gsc-comment-box-main:focus-within {
  box-shadow: none !important;
}

.gsc-comment-box-textarea:focus,
.gsc-comment-box-textarea:focus-visible,
.gsc-comment-box-write textarea:focus,
.gsc-comment-box-write textarea:focus-visible {
  outline: none !important;
  border-color: rgba(252, 76, 2, 0.55) !important;
  box-shadow: none !important;
}
.gsc-comment-box-textarea-extras { border: none !important; background: transparent !important; border-radius: 0 !important; }
.gsc-comment-box-bottom { border: none !important; background: transparent !important; padding: 10px 2px 2px !important; }
.gsc-comment-box-buttons .btn {
  border-radius: 999px !important;
  font-weight: 600 !important;
  font-size: 12px !important;
  padding: 5px 14px !important;
}
.gsc-comment-box-buttons .btn-primary {
  background-color: #fc4c02 !important;
  border-color: rgba(169, 78, 43, 0.45) !important;
  color: #ffffff !important;
}
.gsc-comment-box-buttons .btn-primary:hover { background-color: #d93a00 !important; }
.gsc-reactions { border: none !important; }
.gsc-reactions-count,
.gsc-comments-count,
.gsc-comment-header,
.gsc-left-header h4 { color: #5f5750 !important; font-size: 12px !important; font-weight: 600 !important; }
.gsc-emoji-button {
  border-radius: 999px !important;
  background: #f1ece6 !important;
  border-color: rgba(23, 19, 15, 0.1) !important;
}
.markdown-body { font-size: 12.5px !important; line-height: 1.7 !important; color: #17130f !important; }
.markdown-body a { color: #d93a00 !important; text-decoration: underline; text-underline-offset: 2px; }
.markdown-body blockquote { color: #5f5750 !important; border-left: 3px solid rgba(23, 19, 15, 0.14) !important; }
`;

const DARK = `
main {
  color-scheme: dark;
  --color-canvas-default: #101625;
  --color-canvas-overlay: #101625;
  --color-canvas-subtle: #161d2e;
  --color-canvas-inset: #161d2e;
  --color-fg-default: #e9eefb;
  --color-fg-muted: #98a3bc;
  --color-fg-subtle: #6f7c96;
  --color-border-default: rgba(246, 239, 233, 0.12);
  --color-border-muted: rgba(246, 239, 233, 0.08);
  --color-neutral-muted: rgba(246, 239, 233, 0.07);
  --color-neutral-subtle: rgba(246, 239, 233, 0.04);
  --color-accent-fg: #ffa680;
  --color-accent-emphasis: #ff7a45;
  --color-accent-muted: rgba(238, 149, 117, 0.4);
  --color-accent-subtle: rgba(238, 149, 117, 0.16);
  --color-btn-text: #e9eefb;
  --color-btn-bg: #161d2e;
  --color-btn-border: rgba(246, 239, 233, 0.14);
  --color-btn-hover-bg: #1a2236;
  --color-btn-hover-border: rgba(246, 239, 233, 0.22);
  --color-btn-active-bg: #1a2236;
  --color-btn-selected-bg: #1a2236;
  --color-btn-primary-text: #0a0f1e;
  --color-btn-primary-bg: #ff7a45;
  --color-btn-primary-border: rgba(238, 149, 117, 0.5);
  --color-btn-primary-hover-bg: #9db0ff;
  --color-btn-primary-hover-border: rgba(238, 149, 117, 0.6);
  --color-btn-primary-selected-bg: #ff9d70;
  --color-primer-shadow-focus: 0 0 0 3px rgba(238, 149, 117, 0.4);
  --color-primer-border-active: #ff7a45;
  font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI',
    'PingFang SC', 'Microsoft YaHei', sans-serif;
  font-size: 13px;
  line-height: 1.6;
  background: transparent;
}
.gsc-comment-box,
.gsc-comment-box-tabs,
.gsc-comment-box-bottom,
.gsc-comment-box-textarea,
.gsc-comment-box-textarea-extras,
.gsc-reply-box,
.gsc-comment,
.gsc-timeline-item { border-color: rgba(246, 239, 233, 0.12) !important; }
.gsc-comment-box {
  border-radius: 18px !important;
  box-shadow: none !important;
  overflow: hidden;
}
.gsc-comment-box-tabs {
  border-radius: 0 !important;
  background: #161d2e !important;
  padding: 2px 0 6px !important;
}
.gsc-comment-box-tabs > div { margin: 6px 10px !important; display: flex; gap: 4px; }
.gsc-comment-box-tabs button {
  border: 1px solid transparent !important;
  border-radius: 999px !important;
  background: transparent !important;
  color: #98a3bc !important;
  padding: 3px 14px !important;
  font-size: 11.5px !important;
  font-weight: 600 !important;
  line-height: 1.5 !important;
  box-shadow: none !important;
}
.gsc-comment-box-tabs button.color-text-primary,
.gsc-comment-box-tabs button[class*='color-bg-canvas'] {
  background: #1a2236 !important;
  border-color: rgba(246, 239, 233, 0.12) !important;
  color: #e9eefb !important;
  box-shadow: none !important;
}
.gsc-comment-box-md-toolbar { border: none !important; background: transparent !important; box-shadow: none !important; }
.gsc-toolbar-item { color: #6f7c96 !important; border-radius: 8px !important; }
.gsc-comment-box-write .gsc-comment-box-textarea,
.gsc-comment-box-write textarea {
  background: #101625 !important;
  border: 1px solid rgba(246, 239, 233, 0.1) !important;
  border-radius: 14px !important;
  color: #e9eefb !important;
  font-size: 12.5px !important;
  line-height: 1.7 !important;
  padding: 10px 12px !important;
}
.gsc-comment-box-write,
.gsc-comment-box-write:focus-within,
.gsc-comment-box-main,
.gsc-comment-box-main:focus-within {
  box-shadow: none !important;
}
.gsc-comment-box-textarea:focus,
.gsc-comment-box-textarea:focus-visible,
.gsc-comment-box-write textarea:focus,
.gsc-comment-box-write textarea:focus-visible {
  outline: none !important;
  border-color: rgba(238, 149, 117, 0.6) !important;
  box-shadow: none !important;
}
.gsc-comment-box-textarea-extras { border: none !important; background: transparent !important; border-radius: 0 !important; }
.gsc-comment-box-bottom { border: none !important; background: transparent !important; padding: 10px 2px 2px !important; }
.gsc-comment-box-buttons .btn {
  border-radius: 999px !important;
  font-weight: 600 !important;
  font-size: 12px !important;
  padding: 5px 14px !important;
}
.gsc-comment-box-buttons .btn-primary {
  background-color: #ff7a45 !important;
  border-color: rgba(238, 149, 117, 0.5) !important;
  color: #0a0f1e !important;
}
.gsc-comment-box-buttons .btn-primary:hover { background-color: #9db0ff !important; }
.gsc-reactions { border: none !important; }
.gsc-reactions-count,
.gsc-comments-count,
.gsc-comment-header,
.gsc-left-header h4 { color: #98a3bc !important; font-size: 12px !important; font-weight: 600 !important; }
.gsc-emoji-button {
  border-radius: 999px !important;
  background: #161d2e !important;
  border-color: rgba(246, 239, 233, 0.1) !important;
}
.markdown-body { font-size: 12.5px !important; line-height: 1.7 !important; color: #e9eefb !important; }
.markdown-body a { color: #ffa680 !important; text-decoration: underline; text-underline-offset: 2px; }
.markdown-body blockquote { color: #98a3bc !important; border-left: 3px solid rgba(246, 239, 233, 0.14) !important; }
`;

const CSS: Record<"light" | "dark", string> = { light: LIGHT, dark: DARK };

/** giscus 的 theme 值：data: URL，本地/线上都能生效。 */
export function giscusThemeUrl(theme: "light" | "dark") {
  return `data:text/css;charset=utf-8,${encodeURIComponent(CSS[theme])}`;
}
