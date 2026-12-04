import { isAdmin } from "@/lib/auth/guard";
import { getStore } from "@/lib/db";
import { encodePoints, openPoints } from "@/lib/gpx/points";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * 全量轨迹点：详情页在浏览器里取，Worker 只做流式转发。
 *
 * - R2 里存的是 gzip 字节（上传时压好，省流量），这里用 DecompressionStream
 *   流式解开交给浏览器 —— 不落内存、不 JSON.parse，CPU 开销与字节数线性且很低；
 * - 刻意不返回 `Content-Encoding: gzip`：那需要依赖各层（Next / 边缘）尊重这个头，
 *   一旦被改写就是「双重压缩」，客户端直接报 JSON 解析失败；
 * - `immutable` 一年缓存：同一个 slug 的点集不再变化，第二次访问连 Worker 都不打。
 * - 本地开发（没有 R2）：退回内存里的 seed 点集，方便页面照常工作。
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;

  // 隐私：主理人隐藏的轨迹，访客连点集也拿不到（否则前端裁剪形同虚设）
  const store = await getStore();
  const activity = await store.getBySlug(slug);
  if (!activity) {
    return Response.json({ error: "轨迹点不存在" }, { status: 404 });
  }
  if (activity.visible === false && !(await isAdmin())) {
    return Response.json({ error: "轨迹点不存在" }, { status: 404 });
  }

  const stream = await openPoints(slug);
  if (stream) {
    return new Response(stream.pipeThrough(new DecompressionStream("gzip")), {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  }

  const points = await store.getPoints(slug);
  if (!points?.length) {
    return Response.json({ error: "轨迹点不存在" }, { status: 404 });
  }

  return new Response(encodePoints(points), {
    headers: {
      "Content-Type": "application/json",
      // 兜底数据来自内存，不能长缓存
      "Cache-Control": "no-store",
    },
  });
}
