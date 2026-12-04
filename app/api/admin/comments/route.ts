import { purgeWorkerCache } from "@/lib/cache/purge";
import { guardAdmin } from "@/lib/auth/guard";
import { getCommentSettings, setCommentsEnabled } from "@/lib/comments/settings";
import { ACTIVITIES_TAG } from "@/lib/db";

/**
 * 全站评论总开关（主理人）。
 *
 * 只在 /import 的「站点设置」里用；单条活动的开关仍走 PATCH /api/tracks/[slug]。
 * 关闭 = 所有详情页都不渲染评论区，但主理人仍能看到开关本身。
 */
export async function GET() {
  const denied = await guardAdmin();
  if (denied) return denied;
  return Response.json({ enabled: (await getCommentSettings()).enabled });
}

export async function PATCH(request: Request) {
  const denied = await guardAdmin();
  if (denied) return denied;

  const body = (await request.json().catch(() => null)) as { enabled?: boolean } | null;
  if (!body || typeof body.enabled !== "boolean") {
    return Response.json({ error: "请求格式不对" }, { status: 400 });
  }

  try {
    await setCommentsEnabled(body.enabled);
  } catch {
    // 迁移没跑（settings 表不存在）时别丢一个裸 500，给主理人一条能照做的提示
    return Response.json(
      { error: "写入失败：确认已执行 migrations/0011_comments.sql" },
      { status: 503 }
    );
  }

  // 详情页的 Cache-Tag 是「activities,track:<slug>」：按 activities 清就是全部页面，
  // 点集 / 照片这些 immutable 响应（key 里没有这个 tag）不会被顺带清掉。
  // 总开关是低频操作，宁可多清几个列表页，也不留一个 5 分钟的新旧口径窗口。
  await purgeWorkerCache({ tags: [ACTIVITIES_TAG] });

  return Response.json({ ok: true, enabled: body.enabled });
}
