import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
import d1NextTagCache from "@opennextjs/cloudflare/overrides/tag-cache/d1-next-tag-cache";

/**
 * OpenNext → Cloudflare Workers 配置。
 *
 * 增量缓存落在 R2（绑定 NEXT_INC_CACHE_R2_BUCKET），tag 落在 D1
 * （绑定 NEXT_TAG_CACHE_D1，表见 migrations/0003_next_tag_cache.sql）。
 *
 * 页面本身仍然 force-dynamic（它们都读 searchParams 做筛选，ISR 无法整页缓存），
 * 所以这里缓存的是数据层：unstable_cache 包住 D1 读取，命中时不再打库、
 * 也不再解析几 MB 的 route_json；导入 / 编辑后 revalidateTag("activities") 立即失效。
 *
 * 关于 regional cache（Cache API 前置一层）：试过，**没有启用**。
 * Next 16 下 `bypassTagCacheOnCacheHit` 默认 false，于是 `shouldLazilyUpdateOnCacheHit`
 * 默认为 true —— 每次 Cache API 命中都会在 waitUntil 里再读一次 R2、做一次全量
 * JSON.stringify 并写回 Cache API。listSummaries 的条目约 653KB（parse ≈4ms、
 * stringify ≈6ms），等于每请求多付一次 10ms 级 CPU，只换来省掉 R2 往返的 20–40ms 墙钟。
 * 免费版是 10ms CPU/请求，这笔交易不划算，所以保持直连 R2。
 */
export default defineCloudflareConfig({
  incrementalCache: r2IncrementalCache,
  tagCache: d1NextTagCache,
});
