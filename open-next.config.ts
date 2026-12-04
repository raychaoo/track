import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
import { withRegionalCache } from "@opennextjs/cloudflare/overrides/incremental-cache/regional-cache";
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
 * regional cache：在 R2 前面加一层 Cache API（PoP 本地）。命中时不再走 R2 往返
 * （每次 20–40ms），只有本地没有条目时才回 R2 并顺手补进 Cache API。
 * Next 16 下 `bypassTagCacheOnCacheHit` 保持默认 false —— 我们用了 SWR 语义的
 * `revalidateTag(tag, "max")`，跳过 tag cache 会让 SWR 失效。
 */
export default defineCloudflareConfig({
  incrementalCache: withRegionalCache(r2IncrementalCache, {
    mode: "long-lived",
    // 没有显式 revalidate 的条目在 Cache API 里留 5 分钟，够热又不至于太旧
    defaultLongLivedTtlSec: 300,
  }),
  tagCache: d1NextTagCache,
});
