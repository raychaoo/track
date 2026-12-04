import { safeEqual } from "@/lib/auth/admin";
import { purgeWorkerCache } from "@/lib/cache/purge";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 部署后清一次 Workers Caching（只给 CI 用）。
 *
 * 为什么需要它：`wrangler.jsonc` 开了 `cache.cross_version_cache: true`，HTML 边缘缓存
 * 不随版本失效，而 `/_next/static/*` 的文件名带内容哈希、部署后旧 chunk 会 404。
 * 于是部署后的 TTL 窗口（现在 300s）里，边缘可能还在吐旧版本 HTML，它引用的 JS 已经
 * 没了 —— 页面能出来但不会水合。
 *
 * CI 在 `wrangler deploy` 之后调用这个接口，把整个 Worker 缓存清掉，窗口就消失。
 * 认证用独立的 `PURGE_TOKEN`（Worker secret + GitHub repo secret 各一份），
 * 没配置时返回 503，CI 会跳过并打一行日志，不影响部署本身。
 *
 * 只做一件事（purgeEverything）：这里不做精细失效，选它是因为部署是全量换版本。
 */
export async function POST(request: Request) {
  const expected = process.env.PURGE_TOKEN;
  if (!expected) {
    return Response.json({ error: "未配置 PURGE_TOKEN" }, { status: 503 });
  }

  // 同时接受 `x-purge-token` 和标准 `Authorization: Bearer`
  const bearer = request.headers.get("authorization");
  const provided =
    request.headers.get("x-purge-token") ??
    (bearer?.toLowerCase().startsWith("bearer ") ? bearer.slice(7).trim() : "");

  if (!provided || !(await safeEqual(expected, provided))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  await purgeWorkerCache({ purgeEverything: true });
  return Response.json({ ok: true });
}
