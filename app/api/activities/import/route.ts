import { guardAdmin } from "@/lib/auth/guard";
import { getD1 } from "@/lib/db/raw";
import { boundsOf, decimate, elevationGain, parseGpx } from "@/lib/gpx/parse";
import type { Sport, TrackPoint } from "@/lib/types";

export const runtime = "nodejs";

interface ImportResult {
  fileName: string;
  status: "ok" | "error" | "skipped";
  slug?: string;
  distanceKm?: number;
  message?: string;
}

function shortId(): string {
  return Math.random().toString(36).slice(2, 6);
}

function summarize(points: TrackPoint[], start: string | null, end: string | null) {
  const distanceKm = points[points.length - 1][4] ?? 0;
  const durationSec =
    start && end
      ? Math.max(1, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 1000))
      : Math.max(60, Math.round(distanceKm * 240));

  const hrs = points.map((p) => p[3]).filter((h): h is number => typeof h === "number");
  const eles = points.map((p) => p[2]).filter((e): e is number => typeof e === "number");
  const avgHr = hrs.length ? Math.round(hrs.reduce((s, h) => s + h, 0) / hrs.length) : null;
  const maxHr = hrs.length ? Math.max(...hrs) : null;

  return {
    distanceKm: Math.round(distanceKm * 1000) / 1000,
    durationSec,
    elevationGainM: elevationGain(points),
    maxAltitudeM: eles.length ? Math.max(...eles) : null,
    avgSpeedKmh: durationSec > 0 ? Math.round((distanceKm / (durationSec / 3600)) * 10) / 10 : null,
    avgHr,
    maxHr,
  };
}

export async function POST(request: Request) {
  const denied = await guardAdmin();
  if (denied) return denied;

  const db = await getD1();
  if (!db) {
    return Response.json(
      { error: "当前没有 D1 连接：本地请用 wrangler 起 D1，或部署后再导入。" },
      { status: 503 }
    );
  }

  const form = await request.formData();
  const sport = (form.get("sport") as Sport) || "cycling";
  const files = form.getAll("files").filter((f): f is File => f instanceof File);

  if (!files.length) {
    return Response.json({ error: "没有收到 GPX 文件" }, { status: 400 });
  }

  const results: ImportResult[] = [];

  for (const file of files) {
    try {
      const xml = await file.text();
      const parsed = parseGpx(xml, file.name);
      if (parsed.points.length < 2) {
        results.push({ fileName: file.name, status: "error", message: "解析不到轨迹点" });
        continue;
      }

      const points = decimate(parsed.points);
      const stats = summarize(points, parsed.startTime, parsed.endTime);
      const date = (parsed.startTime ?? new Date().toISOString()).slice(0, 10);
      const slug = `${date}-${shortId()}`;
      const id = `imp-${slug}`;
      const bounds = boundsOf(points);
      const preview = "";

      await db
        .prepare(
          `INSERT INTO activities (id, slug, title, sport, started_at, location, distance_km,
            duration_sec, elapsed_sec, elevation_gain_m, max_altitude_m, avg_speed_kmh,
            max_speed_kmh, avg_hr, max_hr, calories, source, notes, route_json, bounds_json, preview)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          id,
          slug,
          parsed.name,
          sport,
          parsed.startTime ?? `${date}T08:00:00+08:00`,
          null,
          stats.distanceKm,
          stats.durationSec,
          null,
          stats.elevationGainM,
          stats.maxAltitudeM,
          stats.avgSpeedKmh,
          null,
          stats.avgHr,
          stats.maxHr,
          null,
          "GPX 导入",
          null,
          JSON.stringify(points),
          JSON.stringify(bounds),
          preview
        )
        .run();

      await db
        .prepare(
          `INSERT INTO import_jobs (id, filename, activity_id, status, message) VALUES (?, ?, ?, 'ok', ?)`
        )
        .bind(`job-${shortId()}${Date.now()}`, file.name, id, `${stats.distanceKm} km`)
        .run();

      results.push({
        fileName: file.name,
        status: "ok",
        slug,
        distanceKm: stats.distanceKm,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "未知错误";
      results.push({ fileName: file.name, status: "error", message });
    }
  }

  return Response.json({ results });
}
