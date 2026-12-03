import { revalidateTag } from "next/cache";
import { guardAdmin } from "@/lib/auth/guard";
import { ACTIVITIES_TAG } from "@/lib/db";
import { getD1 } from "@/lib/db/raw";
import { describeRoute } from "@/lib/geo/regions";

export const runtime = "nodejs";

/**
 * 给存量活动补齐 region_json（一次性维护接口，配合 scripts/backfill-region.mjs）。
 *
 * 计算本身已经移到浏览器的导入流程里了，这个接口只用于历史数据。
 * 每批只处理几条：describeRoute 单条约 0.5-1ms CPU，免费版单请求只有 10ms 额度。
 * 鉴权用独立的一次性口令 BACKFILL_TOKEN，避免动用站点自己的 ADMIN_TOKEN。
 */

/** D1 里老的 route_json 有的被存成 BLOB，直接 JSON.parse 会抛错 */
function toText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value instanceof ArrayBuffer) return new TextDecoder().decode(value);
  if (Array.isArray(value)) return new TextDecoder().decode(new Uint8Array(value as number[]));
  return "";
}

export async function POST(request: Request) {
  const denied = await guardAdmin();
  const token = request.headers.get("x-backfill-token");
  const expected = process.env.BACKFILL_TOKEN;

  if (denied && !(expected && token === expected)) {
    return Response.json({ error: "没有权限" }, { status: 401 });
  }

  const db = await getD1();
  if (!db) return Response.json({ error: "当前没有 D1 绑定" }, { status: 503 });

  const url = new URL(request.url);
  const limit = Math.min(20, Math.max(1, Number(url.searchParams.get("limit") ?? 5)));

  const { results } = await db
    .prepare("SELECT id, route_json FROM activities WHERE region_json IS NULL LIMIT ?")
    .bind(limit)
    .all<{ id: string; route_json: unknown }>();

  let updated = 0;
  for (const row of results) {
    let region = null;
    try {
      const points = JSON.parse(toText(row.route_json));
      if (Array.isArray(points) && points.length) region = describeRoute(points);
    } catch {
      region = null;
    }
    // 即使算不出来也写 "null"：否则这批行会被反复选中，进度永远推不动
    await db
      .prepare("UPDATE activities SET region_json = ? WHERE id = ?")
      .bind(JSON.stringify(region), row.id)
      .run();
    updated += 1;
  }

  const { results: left } = await db
    .prepare("SELECT COUNT(*) AS n FROM activities WHERE region_json IS NULL")
    .all<{ n: number }>();

  if (updated > 0) revalidateTag(ACTIVITIES_TAG, "max");

  return Response.json({ updated, remaining: left[0]?.n ?? 0 });
}