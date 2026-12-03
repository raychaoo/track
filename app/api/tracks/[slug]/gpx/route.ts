import { guardAdmin } from "@/lib/auth/guard";
import { getStore } from "@/lib/db";
import { buildGpx } from "@/lib/gpx/build";
import { readPoints } from "@/lib/gpx/points";
import { openGpxSource } from "@/lib/gpx/source";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const HEADERS_BASE = {
  "Content-Type": "application/gpx+xml; charset=utf-8",
  "Cache-Control": "no-store",
} as const;

/**
 * 单条导出 GPX —— 只给主理人。
 *
 * 首选 R2 里留存的原始文件：直接把这个流交给 Response，Worker 不做任何解析/复制，
 * 几 MB 的 GPX 对免费套餐的 CPU 配额几乎零成本；没有原文件时读 R2 的全量点重建
 * （X-Gpx-Source: rebuilt），时间轴用点自带的采样时刻。
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const denied = await guardAdmin();
  if (denied) return denied;

  const { slug } = await params;

  const source = await openGpxSource(slug);
  if (source) {
    return new Response(source, {
      headers: {
        ...HEADERS_BASE,
        "Content-Disposition": `attachment; filename="${slug}.gpx"`,
        "X-Gpx-Source": "original",
      },
    });
  }

  const store = await getStore();
  const activity = await store.getBySlug(slug);
  if (!activity) {
    return Response.json({ error: "轨迹不存在" }, { status: 404 });
  }

  // 优先 R2 全量点；本地开发 / 极端情况下退回 store 里的点
  const points = (await readPoints(slug)) ?? (await store.getPoints(slug)) ?? [];
  if (points.length < 2) {
    return Response.json({ error: "没有可导出的轨迹点" }, { status: 404 });
  }

  return new Response(buildGpx(activity, points, { hr: true, time: true, fuzz: false }), {
    headers: {
      ...HEADERS_BASE,
      "Content-Disposition": `attachment; filename="${slug}.gpx"`,
      "X-Gpx-Source": "rebuilt",
    },
  });
}
