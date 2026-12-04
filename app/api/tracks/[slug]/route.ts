import { revalidateTag } from "next/cache";
import { guardAdmin } from "@/lib/auth/guard";
import { ACTIVITIES_TAG } from "@/lib/db";
import { purgeWorkerCache } from "@/lib/cache/purge";
import { getD1 } from "@/lib/db/raw";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const denied = await guardAdmin();
  if (denied) return denied;

  const { slug } = await params;
  const body = (await request.json().catch(() => null)) as
    | { title?: string; notes?: string; location?: string }
    | null;
  if (!body) return Response.json({ error: "请求格式不对" }, { status: 400 });

  const db = await getD1();
  if (!db) {
    return Response.json(
      { error: "编辑需要 D1：本地请用 wrangler 起 D1，或部署后再改。" },
      { status: 503 }
    );
  }

  const fields: string[] = [];
  const values: unknown[] = [];
  if (typeof body.title === "string" && body.title.trim()) {
    fields.push("title = ?");
    values.push(body.title.trim());
  }
  if (typeof body.notes === "string") {
    fields.push("notes = ?");
    values.push(body.notes.trim() || null);
  }
  if (typeof body.location === "string") {
    fields.push("location = ?");
    values.push(body.location.trim() || null);
  }
  if (!fields.length) return Response.json({ error: "没有要更新的字段" }, { status: 400 });

  fields.push("updated_at = datetime('now')");
  await db
    .prepare(`UPDATE activities SET ${fields.join(", ")} WHERE slug = ?`)
    .bind(...values, slug)
    .run();

  // 标题 / 备注 / 地点都在列表与详情里出现，改完立刻让缓存失效
  revalidateTag(ACTIVITIES_TAG, "max");
  // Workers Caching 的页面缓存也在 Worker 前面，一并清掉
  await purgeWorkerCache();
  return Response.json({ ok: true });
}
