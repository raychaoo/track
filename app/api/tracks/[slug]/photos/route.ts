import { revalidateTag } from "next/cache";
import { guardAdmin } from "@/lib/auth/guard";
import { ACTIVITIES_TAG } from "@/lib/db";
import { getD1 } from "@/lib/db/raw";
import { purgeWorkerCache } from "@/lib/cache/purge";
import { isAllowedImage } from "@/lib/photos/allowed";
import { saveActivityPhoto } from "@/lib/photos/store";

export const runtime = "nodejs";

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

type Params = Promise<{ slug: string }>;

/** 主理人给已有活动补图；一次请求一张，前端多选时循环调用 */
export async function POST(request: Request, { params }: { params: Params }) {
  const denied = await guardAdmin();
  if (denied) return denied;

  const { slug } = await params;
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "请求格式不对" }, { status: 400 });
  }

  const photo = form.get("photo");
  if (!(photo instanceof File)) {
    return Response.json({ error: "没有收到图片" }, { status: 400 });
  }
  if (!isAllowedImage(photo.type)) {
    return Response.json({ error: "只支持 PNG / JPG / WebP / GIF 图片" }, { status: 415 });
  }
  if (photo.size > MAX_PHOTO_BYTES) {
    return Response.json({ error: "图片不能超过 8MB" }, { status: 413 });
  }

  const db = await getD1();
  if (db) {
    const activity = await db
      .prepare(`SELECT id FROM activities WHERE slug = ?`)
      .bind(slug)
      .first<{ id: string }>();
    if (!activity) return Response.json({ error: "活动不存在" }, { status: 404 });

    const result = await saveActivityPhoto(db, activity.id, slug, photo);
    if (!result.saved) {
      return Response.json({ error: result.message ?? "图片保存失败" }, { status: 503 });
    }
    revalidateTag(ACTIVITIES_TAG, "max");
    await purgeWorkerCache();
    return Response.json({ ok: true, photo: result.photo });
  }
  if (process.env.NODE_ENV === "production") {
    return Response.json({ error: "当前没有 D1 / R2 绑定" }, { status: 503 });
  }

  // 本地开发态没有 D1/R2，写完后同样让缓存失效
  const { addLocalPhoto } = await import("@/lib/db/local-write");
  const result = await addLocalPhoto(slug, photo);
  if (!result.ok) {
    return Response.json({ error: result.message ?? "图片保存失败" }, { status: 400 });
  }
  revalidateTag(ACTIVITIES_TAG, "max");
  await purgeWorkerCache();
  return Response.json({ ok: true });
}
