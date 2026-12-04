import { CITY_GEO_KEY, getCityGeoObject, loadCities } from "@/lib/geo/cities";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 城市边界数据出口（公开只读，约 868KB / gzip 252KB）。
 *
 * 线上：R2 里存的是 gzip 字节，这里**原样转发**，Worker 既不解析也不复制，
 *       CPU 几乎为零；响应带 1 小时边缘缓存，浏览器每个会话最多下两次。
 * 本地：没有 R2 binding 时退回仓库里的 `data/china-cities.json`（不缓存）。
 */
export async function GET(request: Request) {
  const object = await getCityGeoObject();

  if (object) {
    const acceptsGzip = (request.headers.get("accept-encoding") ?? "").includes("gzip");
    const headers = new Headers({
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=3600, stale-while-revalidate=86400, stale-if-error=86400",
      // 一个带 gzip、一个不带的变体，交由缓存按 Vary 分开存
      vary: "accept-encoding",
    });
    if (object.etag) headers.set("etag", object.etag);

    if (acceptsGzip) {
      headers.set("content-encoding", "gzip");
      return new Response(object.body, { headers });
    }
    // 少数客户端（curl / 脚本）不接受 gzip：流式解压后再返回，不落内存
    return new Response(object.body.pipeThrough(new DecompressionStream("gzip")), { headers });
  }

  const cities = await loadCities();
  return Response.json(
    { cities },
    { headers: { "cache-control": "no-store" }, status: cities.length ? 200 : 503 }
  );
}
