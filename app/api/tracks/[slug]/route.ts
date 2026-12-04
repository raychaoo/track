import { revalidateTag } from "next/cache";
import { guardAdmin } from "@/lib/auth/guard";
import { ACTIVITIES_TAG } from "@/lib/db";
import { purgeWorkerCache } from "@/lib/cache/purge";
import { getD1 } from "@/lib/db/raw";
import { normalizePrivacyMeters } from "@/lib/privacy";

interface PatchBody {
  title?: string;
  notes?: string;
  location?: string;
  visible?: boolean;
  hideStartM?: number;
  hideEndM?: number;
  /** 单条活动的评论开关；全站总开关在 /api/admin/comments */
  commentsEnabled?: boolean;
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const denied = await guardAdmin();
  if (denied) return denied;

  const { slug } = await params;
  const body = (await request.json().catch(() => null)) as PatchBody | null;
  if (!body) return Response.json({ error: "请求格式不对" }, { status: 400 });

  const hasTextFields =
    typeof body.title === "string" ||
    typeof body.notes === "string" ||
    typeof body.location === "string";
  const hasVisibility = typeof body.visible === "boolean";
  const hasHideStart = typeof body.hideStartM === "number";
  const hasHideEnd = typeof body.hideEndM === "number";
  const hasComments = typeof body.commentsEnabled === "boolean";
  const hasPrivacy = hasVisibility || hasHideStart || hasHideEnd;

  const db = await getD1();
  if (!db) {
    // 本地 next dev 没有 D1：隐私 / 评论设置落到 data/local-privacy.json
    if ((hasPrivacy || hasComments) && !hasTextFields) {
      const { setLocalPrivacy } = await import("@/lib/db/local-write");
      await setLocalPrivacy(slug, {
        ...(hasVisibility ? { visible: body.visible } : {}),
        ...(hasHideStart ? { hideStartM: normalizePrivacyMeters(body.hideStartM) } : {}),
        ...(hasHideEnd ? { hideEndM: normalizePrivacyMeters(body.hideEndM) } : {}),
        ...(hasComments ? { commentsEnabled: body.commentsEnabled } : {}),
      });
      // expire: 0 = 立即过期（不是 "max" 的 stale-while-revalidate）
      revalidateTag(ACTIVITIES_TAG, { expire: 0 });
      return Response.json({ ok: true });
    }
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
  if (hasVisibility) {
    fields.push("visible = ?");
    values.push(body.visible ? 1 : 0);
  }
  if (hasHideStart) {
    fields.push("hide_start_m = ?");
    values.push(normalizePrivacyMeters(body.hideStartM));
  }
  if (hasHideEnd) {
    fields.push("hide_end_m = ?");
    values.push(normalizePrivacyMeters(body.hideEndM));
  }
  if (hasComments) {
    fields.push("comments_enabled = ?");
    values.push(body.commentsEnabled ? 1 : 0);
  }
  if (!fields.length) return Response.json({ error: "没有要更新的字段" }, { status: 400 });

  fields.push("updated_at = datetime('now')");
  await db
    .prepare(`UPDATE activities SET ${fields.join(", ")} WHERE slug = ?`)
    .bind(...values, slug)
    .run();

  // 标题 / 备注 / 地点 / 可见性 / 隐私裁剪都会影响页面，改完立刻让缓存失效。
  // 这里不用 "max"（stale-while-revalidate）：切换后下一次请求就应该看到新口径。
  revalidateTag(ACTIVITIES_TAG, { expire: 0 });
  // Workers Caching 的页面缓存也在 Worker 前面：按 tag 清，只清受影响的页面，
  // 不去动点集 / 照片这些 immutable 的响应。只改备注 / 评论开关时连列表页都不用清。
  const affectsLists = fields.some(
    (field) => !field.startsWith("notes") && !field.startsWith("comments_enabled")
  );
  await purgeWorkerCache(
    affectsLists ? { tags: [ACTIVITIES_TAG] } : { tags: [`track:${slug}`] }
  );
  return Response.json({ ok: true });
}
