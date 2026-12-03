import { cache } from "react";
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

/**
 * 同一个请求里 layout 和 page 都会要一遍摘要 / 轨迹列表（layout 拿年份、page 拿统计），
 * 用 React cache 合并成一次 D1 查询，省掉一半往返。
 */
export const listSummariesCached = cache(async () => (await getStore()).listSummaries());

export const listRoutesCached = cache(async () => (await getStore()).listRoutes());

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
