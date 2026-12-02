import { defineCloudflareConfig } from "@opennextjs/cloudflare";

/**
 * OpenNext → Cloudflare Workers 配置。
 * 页面全部 force-dynamic，暂时不需要增量缓存；以后加 ISR 时在这里挂 R2 缓存。
 */
export default defineCloudflareConfig({});
