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
  --color-canvas-subtle: #f7f4ef;
  --color-canvas-inset: #f7f4ef;
  --color-fg-default: #23211d;
  --color-fg-muted: #6f6a60;
  --color-fg-subtle: #8a8378;
  --color-border-default: rgba(35, 33, 29, 0.12);
  --color-border-muted: rgba(35, 33, 29, 0.08);
  --color-neutral-muted: rgba(35, 33, 29, 0.06);
  --color-neutral-subtle: rgba(35, 33, 29, 0.04);
  --color-accent-fg: #a94e2b;
  --color-accent-emphasis: #dd7454;
  --color-accent-muted: rgba(221, 116, 84, 0.35);
  --color-accent-subtle: rgba(221, 116, 84, 0.12);
  --color-btn-text: #23211d;
  --color-btn-bg: #ffffff;
  --color-btn-border: rgba(35, 33, 29, 0.14);
  --color-btn-hover-bg: #f7f4ef;
  --color-btn-hover-border: rgba(35, 33, 29, 0.2);
  --color-btn-active-bg: #f1ece3;
  --color-btn-selected-bg: #f1ece3;
  --color-btn-primary-text: #ffffff;
  --color-btn-primary-bg: #dd7454;
  --color-btn-primary-border: rgba(169, 78, 43, 0.45);
  --color-btn-primary-hover-bg: #c96745;
  --color-btn-primary-hover-border: rgba(169, 78, 43, 0.55);
  --color-btn-primary-selected-bg: #b85c3c;
  --color-primer-shadow-focus: 0 0 0 3px rgba(221, 116, 84, 0.35);
  --color-primer-border-active: #dd7454;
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
.gsc-timeline-item { border-color: rgba(35, 33, 29, 0.12) !important; }
.gsc-comment-box {
  border-radius: 18px !important;
  box-shadow: none !important;
  overflow: hidden;
}
.gsc-comment-box-tabs {
  border-radius: 0 !important;
  background: #f7f4ef !important;
  padding: 2px 0 6px !important;
}
.gsc-comment-box-tabs > div { margin: 6px 10px !important; display: flex; gap: 4px; }
.gsc-comment-box-tabs button {
  border: 1px solid transparent !important;
  border-radius: 999px !important;
  background: transparent !important;
  color: #6f6a60 !important;
  padding: 3px 14px !important;
  font-size: 11.5px !important;
  font-weight: 600 !important;
  line-height: 1.5 !important;
  box-shadow: none !important;
}
.gsc-comment-box-tabs button.color-text-primary,
.gsc-comment-box-tabs button[class*='color-bg-canvas'] {
  background: #ffffff !important;
  border-color: rgba(35, 33, 29, 0.12) !important;
  color: #23211d !important;
  box-shadow: 0 1px 2px rgba(35, 33, 29, 0.05) !important;
}
.gsc-comment-box-md-toolbar { border: none !important; background: transparent !important; box-shadow: none !important; }
.gsc-toolbar-item { color: #8a8378 !important; border-radius: 8px !important; }
.gsc-comment-box-write .gsc-comment-box-textarea,
.gsc-comment-box-write textarea {
  background: #ffffff !important;
  border: 1px solid rgba(35, 33, 29, 0.1) !important;
  border-radius: 14px !important;
  color: #23211d !important;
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
  border-color: rgba(221, 116, 84, 0.55) !important;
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
  background-color: #dd7454 !important;
  border-color: rgba(169, 78, 43, 0.45) !important;
  color: #ffffff !important;
}
.gsc-comment-box-buttons .btn-primary:hover { background-color: #c96745 !important; }
.gsc-reactions { border: none !important; }
.gsc-reactions-count,
.gsc-comments-count,
.gsc-comment-header,
.gsc-left-header h4 { color: #6f6a60 !important; font-size: 12px !important; font-weight: 600 !important; }
.gsc-emoji-button {
  border-radius: 999px !important;
  background: #f7f4ef !important;
  border-color: rgba(35, 33, 29, 0.1) !important;
}
.markdown-body { font-size: 12.5px !important; line-height: 1.7 !important; color: #23211d !important; }
.markdown-body a { color: #a94e2b !important; text-decoration: underline; text-underline-offset: 2px; }
.markdown-body blockquote { color: #6f6a60 !important; border-left: 3px solid rgba(35, 33, 29, 0.14) !important; }
`;

const DARK = `
main {
  color-scheme: dark;
  --color-canvas-default: #1d1b18;
  --color-canvas-overlay: #1d1b18;
  --color-canvas-subtle: #26231f;
  --color-canvas-inset: #26231f;
  --color-fg-default: #f4efe7;
  --color-fg-muted: #948c80;
  --color-fg-subtle: #7d766b;
  --color-border-default: rgba(244, 239, 231, 0.12);
  --color-border-muted: rgba(244, 239, 231, 0.08);
  --color-neutral-muted: rgba(244, 239, 231, 0.07);
  --color-neutral-subtle: rgba(244, 239, 231, 0.04);
  --color-accent-fg: #ffb79a;
  --color-accent-emphasis: #ee9575;
  --color-accent-muted: rgba(238, 149, 117, 0.4);
  --color-accent-subtle: rgba(238, 149, 117, 0.16);
  --color-btn-text: #f4efe7;
  --color-btn-bg: #26231f;
  --color-btn-border: rgba(244, 239, 231, 0.14);
  --color-btn-hover-bg: #2f2b25;
  --color-btn-hover-border: rgba(244, 239, 231, 0.22);
  --color-btn-active-bg: #2f2b25;
  --color-btn-selected-bg: #2f2b25;
  --color-btn-primary-text: #241611;
  --color-btn-primary-bg: #ee9575;
  --color-btn-primary-border: rgba(238, 149, 117, 0.5);
  --color-btn-primary-hover-bg: #f2a88c;
  --color-btn-primary-hover-border: rgba(238, 149, 117, 0.6);
  --color-btn-primary-selected-bg: #e78a68;
  --color-primer-shadow-focus: 0 0 0 3px rgba(238, 149, 117, 0.4);
  --color-primer-border-active: #ee9575;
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
.gsc-timeline-item { border-color: rgba(244, 239, 231, 0.12) !important; }
.gsc-comment-box {
  border-radius: 18px !important;
  box-shadow: none !important;
  overflow: hidden;
}
.gsc-comment-box-tabs {
  border-radius: 0 !important;
  background: #26231f !important;
  padding: 2px 0 6px !important;
}
.gsc-comment-box-tabs > div { margin: 6px 10px !important; display: flex; gap: 4px; }
.gsc-comment-box-tabs button {
  border: 1px solid transparent !important;
  border-radius: 999px !important;
  background: transparent !important;
  color: #948c80 !important;
  padding: 3px 14px !important;
  font-size: 11.5px !important;
  font-weight: 600 !important;
  line-height: 1.5 !important;
  box-shadow: none !important;
}
.gsc-comment-box-tabs button.color-text-primary,
.gsc-comment-box-tabs button[class*='color-bg-canvas'] {
  background: #2f2b25 !important;
  border-color: rgba(244, 239, 231, 0.12) !important;
  color: #f4efe7 !important;
  box-shadow: none !important;
}
.gsc-comment-box-md-toolbar { border: none !important; background: transparent !important; box-shadow: none !important; }
.gsc-toolbar-item { color: #7d766b !important; border-radius: 8px !important; }
.gsc-comment-box-write .gsc-comment-box-textarea,
.gsc-comment-box-write textarea {
  background: #1d1b18 !important;
  border: 1px solid rgba(244, 239, 231, 0.1) !important;
  border-radius: 14px !important;
  color: #f4efe7 !important;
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
  background-color: #ee9575 !important;
  border-color: rgba(238, 149, 117, 0.5) !important;
  color: #241611 !important;
}
.gsc-comment-box-buttons .btn-primary:hover { background-color: #f2a88c !important; }
.gsc-reactions { border: none !important; }
.gsc-reactions-count,
.gsc-comments-count,
.gsc-comment-header,
.gsc-left-header h4 { color: #948c80 !important; font-size: 12px !important; font-weight: 600 !important; }
.gsc-emoji-button {
  border-radius: 999px !important;
  background: #26231f !important;
  border-color: rgba(244, 239, 231, 0.1) !important;
}
.markdown-body { font-size: 12.5px !important; line-height: 1.7 !important; color: #f4efe7 !important; }
.markdown-body a { color: #ffb79a !important; text-decoration: underline; text-underline-offset: 2px; }
.markdown-body blockquote { color: #948c80 !important; border-left: 3px solid rgba(244, 239, 231, 0.14) !important; }
`;

const CSS: Record<"light" | "dark", string> = { light: LIGHT, dark: DARK };

/** giscus 的 theme 值：data: URL，本地/线上都能生效。 */
export function giscusThemeUrl(theme: "light" | "dark") {
  return `data:text/css;charset=utf-8,${encodeURIComponent(CSS[theme])}`;
}
