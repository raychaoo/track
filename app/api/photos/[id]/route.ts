import { revalidateTag } from "next/cache";
import { guardAdmin } from "@/lib/auth/guard";
import { ACTIVITIES_TAG } from "@/lib/db";
import { getD1, getR2 } from "@/lib/db/raw";
import { removeActivityPhoto } from "@/lib/photos/store";

export const runtime = "nodejs";

/** 活动图片代理：R2 桶不公开，详情页统一走这个只读接口 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const db = await getD1();

  // 本地 next dev 没有 D1 / R2，图片落在 data/uploads，走同一套 URL
  if (!db) {
    const { findLocalPhoto, readLocalPhoto, mimeFromName } = await import(
      "@/lib/db/local-write"
    );
    const found = await findLocalPhoto(id);
    if (!found) return new Response("图片不存在", { status: 404 });
    const bytes = await readLocalPhoto(found.key);
    if (!bytes) return new Response("图片不存在", { status: 404 });
    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": mimeFromName(found.key),
        "cache-control": "no-store",
      },
    });
  }

  const bucket = await getR2();
  if (!bucket) return new Response("图片存储未配置", { status: 503 });

  const row = await db
    .prepare(`SELECT r2_key FROM activity_photos WHERE id = ?`)
    .bind(id)
    .first<{ r2_key: string }>();
  if (!row) return new Response("图片不存在", { status: 404 });

  const object = await bucket.get(row.r2_key);
  if (!object) return new Response("图片不存在", { status: 404 });

  return new Response(object.body, {
    headers: {
      "content-type": object.httpMetadata?.contentType ?? "image/jpeg",
      "cache-control": "public, max-age=31536000, immutable",
    },
  });
}

/** 主理人删除图片：同时清 R2 对象与 activity_photos 行 */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await guardAdmin();
  if (denied) return denied;

  const { id } = await params;
  const db = await getD1();

  if (db) {
    const ok = await removeActivityPhoto(db, id);
    if (!ok) return Response.json({ error: "图片不存在" }, { status: 404 });
    revalidateTag(ACTIVITIES_TAG, "max");
    return Response.json({ ok: true });
  }

  if (process.env.NODE_ENV === "production") {
    return Response.json({ error: "当前没有 D1 / R2 绑定" }, { status: 503 });
  }

  const { deleteLocalPhoto } = await import("@/lib/db/local-write");
  const ok = await deleteLocalPhoto(id);
  if (!ok) return Response.json({ error: "图片不存在" }, { status: 404 });
  revalidateTag(ACTIVITIES_TAG, "max");
  return Response.json({ ok: true });
}
