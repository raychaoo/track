import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * 清空 Workers Caching（页面边缘缓存）。
 *
 * 背景：页面 HTML 由 Workers Caching 缓存在 Worker 前面（`max-age=300`），
 * 写入之后如果不主动清，访客最多会看到 5 分钟的旧数据；主理人登录后也可能
 * 命中游客那份缓存页（Cache key 不含 Cookie），看到没有管理入口的版本。
 *
 * 两种清理粒度：
 * - `purgeEverything`：导入 / 登录 / 退出这类会改变一切的操作（点集、照片、列表都可能变）；
 * - `tags`：只改一条轨迹的标题 / 隐私这类操作。页面响应带 `Cache-Tag`（见 middleware.ts），
 *   按 tag 清不会顺带把点集、照片这些 immutable 响应也清掉。
 *
 * `ctx.cache` 只在 wrangler 里开了 `cache.enabled` 时才存在，
 * 本地 next dev / next start 没有，所以这里全部可选链 + 吞异常：
 * 缓存清理失败不该让写入失败。
 */
export async function purgeWorkerCache(options?: {
  tags?: string[];
  purgeEverything?: boolean;
}): Promise<void> {
  try {
    const ctx = (await getCloudflareContext({ async: true })) as {
      ctx?: {
        cache?: {
          purge?: (options?: { purgeEverything?: boolean; tags?: string[] }) => Promise<void>;
        };
      };
    };
    const cache = ctx.ctx?.cache;
    if (!cache?.purge) return;
    if (options?.tags?.length) {
      await cache.purge({ tags: options.tags });
      return;
    }
    await cache.purge({ purgeEverything: true });
  } catch {
    /* 本地没有 Workers Caching，忽略 */
  }
}
