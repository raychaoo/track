import { cache } from "react";
import { unstable_cache } from "next/cache";
import type { ActivityStore } from "./store";
import { createD1Store, type D1Database } from "./d1";

let cached: ActivityStore | null = null;

/** 在 Workers 里拿 D1 binding；本地 next dev / build 没有 binding，返回 null。
 *  显式用 TRACK_DB=d1 打开，避免构建期静态渲染时误连一个空库。 */
async function resolveD1(): Promise<D1Database | null> {
  if (process.env.TRACK_DB !== "d1") return null;
  try {
    const mod = (await import("@opennextjs/cloudflare")) as unknown as {
      getCloudflareContext: (opts?: { async?: boolean }) => unknown;
    };
    const ctx = (await mod.getCloudflareContext({ async: true })) as
      | { env?: Record<string, unknown> }
      | undefined;
    const db = ctx?.env?.DB as D1Database | undefined;
    return db ?? null;
  } catch {
    return null;
  }
}

export async function getStore(): Promise<ActivityStore> {
  if (cached) return cached;
  const db = await resolveD1();
  if (db) {
    cached = createD1Store(db);
  } else {
    const { createLocalStore } = await import("./local");
    cached = createLocalStore();
  }
  return cached;
}

/** 活动数据统一用的缓存标签：导入 / 编辑 / 图片变更后 revalidateTag 立即失效 */
export const ACTIVITIES_TAG = "activities";

/**
 * 兜底过期时间。数据只在导入 / 编辑时变化，写入路径都会 revalidateTag，
 * 所以这里放长一些让命中率起来（60s 时一半请求会回源，反而比缓存前更慢）。
 */
const REVALIDATE_SECONDS = 3600;

/**
 * React cache 负责「同一请求内只算一次」，unstable_cache 负责「跨请求命中 R2 增量缓存」。
 *
 * 页面本身是 force-dynamic（都读 searchParams 做筛选，ISR 没法整页缓存），
 * 所以把成本最高的两次 D1 读取（摘要 82 行、轨迹含 route_json 约 2.6MB）
 * 挪到 R2 里：命中时不再打库、也不再由 D1 序列化那几个 MB 的 JSON。
 */
export const listSummariesCached = cache(
  unstable_cache(async () => (await getStore()).listSummaries(), ["activities-summaries"], {
    tags: [ACTIVITIES_TAG],
    revalidate: REVALIDATE_SECONDS,
  })
);

/**
 * 注意：这里**不要**再包 unstable_cache。
 *
 * 轨迹数据是一条 ~2.6MB 的 JSON。缓存命中时仍然要把这 2.6MB 反序列化一次，
 * 叠加 D1 查询里的 JSON.parse，单请求 CPU 直接顶到免费版 10ms 上限（Error 1102）。
 * 缓存换来的是墙钟时间，代价是 CPU —— CPU 才是这里的瓶颈。
 * 真正的解法是在导入时把列表页需要的派生数据（省市、抽稀几何）写进库表，
 * 让页面不再读 route_json；那一步需要一次数据回填，待后续处理。
 */
export const listRoutesCached = cache(async () => (await getStore()).listRoutes());
/**
 * 列表投影（抽稀几何 + 派生字段）。相比 route_json 只有约 1/6 的体积，
 * 解析开销可以忽略，缓存它不会重演 CPU 超限的问题。
 */
export const listCardsCached = cache(async () => (await getStore()).listCards());

/** 同路线匹配只需要起点与统计值 */
export const listHeadsCached = cache(
  unstable_cache(async () => (await getStore()).listHeads(), ["activities-heads"], {
    tags: [ACTIVITIES_TAG],
    revalidate: REVALIDATE_SECONDS,
  })
);