import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * 清空 Workers Caching（页面边缘缓存）。
 *
 * 背景：页面 HTML 现在由 Workers Caching 缓存在 Worker 前面（TTL 60s），
 * 写入之后如果不主动清，访客最多会看到 60s 的旧数据；主理人登录后也可能
 * 命中游客那份缓存页（Cache key 不含 Cookie），看到没有管理入口的版本。
 *
 * `ctx.cache` 只在 wrangler 里开了 `cache.enabled` 时才存在，
 * 本地 next dev / next start 没有，所以这里全部可选链 + 吞异常：
 * 缓存清理失败不该让写入失败。
 */
export async function purgeWorkerCache(): Promise<void> {
  try {
    const ctx = (await getCloudflareContext({ async: true })) as {
      ctx?: { cache?: { purge?: (options?: { purgeEverything?: boolean }) => Promise<void> } };
    };
    await ctx.ctx?.cache?.purge?.({ purgeEverything: true });
  } catch {
    /* 本地没有 Workers Caching，忽略 */
  }
}
