import { getStore } from "@/lib/db";

export const dynamic = "force-dynamic";

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * 把 D1 里的抽稀轨迹重新拼成 GPX。
 * 注意：我们只存了「累计里程」，没有逐点时间，所以时间轴按总时长均分近似还原；
 * 需要精确时间的话，原始 GPX 应存进 R2。
 */
function buildGpx(
  activity: NonNullable<Awaited<ReturnType<Awaited<ReturnType<typeof getStore>>["getBySlug"]>>>,
  opts: { hr: boolean; time: boolean; fuzz: boolean }
): string {
  let points = activity.route.points;
  if (opts.fuzz && points.length > 4) {
    const total = points.at(-1)?.[4] ?? 0;
    const margin = 0.2; // 起终点各裁掉 200m
    points = points.filter((p) => {
      const km = p[4];
      return km !== null && km >= margin && km <= total - margin;
    });
    if (points.length < 2) points = activity.route.points;
  }
  const start = new Date(activity.startedAt).getTime();
  const stepMs = points.length > 1 ? (activity.durationSec * 1000) / (points.length - 1) : 0;

  const trkpts = points
    .map((point, i) => {
      const [lat, lon, ele, hr] = point;
      const power = point[6] ?? null;
      const cadence = point[7] ?? null;
      const temperature = point[8] ?? null;
      const parts = [`<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}">`];
      if (ele !== null) parts.push(`<ele>${ele}</ele>`);
      if (opts.time) {
        parts.push(`<time>${new Date(start + stepMs * i).toISOString()}</time>`);
      }
      const trackPointExt: string[] = [];
      if (opts.hr && hr !== null) trackPointExt.push(`<gpxtpx:hr>${hr}</gpxtpx:hr>`);
      if (cadence !== null) trackPointExt.push(`<gpxtpx:cad>${cadence}</gpxtpx:cad>`);
      if (temperature !== null) trackPointExt.push(`<gpxtpx:atemp>${temperature}</gpxtpx:atemp>`);
      const extensions = [
        trackPointExt.length
          ? `<gpxtpx:TrackPointExtension>${trackPointExt.join("")}</gpxtpx:TrackPointExtension>`
          : "",
        power !== null ? `<power>${power}</power>` : "",
      ]
        .filter(Boolean)
        .join("");
      if (extensions) parts.push(`<extensions>${extensions}</extensions>`);
      parts.push("</trkpt>");
      return `      ${parts.join("")}`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Track" xmlns="http://www.topografix.com/GPX/1/1"
     xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
  <metadata>
    <name>${esc(activity.title)}</name>
${opts.time ? `    <time>${new Date(activity.startedAt).toISOString()}</time>\n` : ""}  </metadata>
  <trk>
    <name>${esc(activity.title)}</name>
    <type>${activity.sport}</type>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const store = await getStore();
  const activity = await store.getBySlug(slug);
  if (!activity) {
    return Response.json({ error: "轨迹不存在" }, { status: 404 });
  }

  const url = new URL(request.url);
  const hr = url.searchParams.get("hr") !== "0";
  const time = url.searchParams.get("time") !== "0";
  const fuzz = url.searchParams.get("fuzz") === "1";

  const gpx = buildGpx(activity, { hr, time, fuzz });
  return new Response(gpx, {
    headers: {
      "Content-Type": "application/gpx+xml; charset=utf-8",
      "Content-Disposition": `attachment; filename="${encodeURIComponent(activity.slug)}.gpx"`,
      "Cache-Control": "no-store",
    },
  });
}
