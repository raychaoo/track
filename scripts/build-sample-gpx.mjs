/**
 * 生成导入页「载入示例」用的 GPX。
 *
 *   node scripts/build-sample-gpx.mjs
 *
 * 轨迹是一条虚构的松山湖环线：约 129.5km、1200 个点，带海拔、时间与心率，
 * 只用于演示解析 / 预览 / 写库流程，不对应任何真实骑行。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outFile = path.join(root, "public", "sample.gpx");

const N = 1200;
const TARGET_KM = 129.48;
const CENTER = { lat: 22.945, lon: 113.87 };
const START = new Date("2026-09-12T08:12:00+08:00");

function shape(t) {
  const a = 2 * Math.PI * t;
  return {
    // 两条低频正弦叠出不对称的环线，再加一点高频让地图上不至于太像椭圆
    lat:
      CENTER.lat +
      0.128 * Math.sin(a) +
      0.032 * Math.sin(3 * a + 0.7) +
      0.01 * Math.sin(7 * a + 1.9),
    lon:
      CENTER.lon +
      0.172 * Math.cos(a) +
      0.038 * Math.cos(2 * a + 1.1) +
      0.013 * Math.sin(6 * a + 0.4),
  };
}

function haversineKm(a, b) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function loopLength(points) {
  let sum = 0;
  for (let i = 1; i < points.length; i += 1) sum += haversineKm(points[i - 1], points[i]);
  return sum + haversineKm(points[points.length - 1], points[0]);
}

function formatTime(date) {
  const pad = (n, w = 2) => String(n).padStart(w, "0");
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? "+" : "-";
  const off = Math.abs(offsetMin);
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` +
    `${sign}${pad(Math.floor(off / 60))}:${pad(off % 60)}`
  );
}

/* ---------- 1. 先画环线，再缩放到目标里程 ---------- */
let base = Array.from({ length: N }, (_, i) => shape(i / N));
const scale = TARGET_KM / loopLength(base);
base = base.map((p) => ({
  lat: CENTER.lat + (p.lat - CENTER.lat) * scale,
  lon: CENTER.lon + (p.lon - CENTER.lon) * scale,
}));

/* ---------- 2. 速度曲线：均速约 19，插入一段 54 的冲刺 ---------- */
const segments = [];
for (let i = 1; i <= N; i += 1) {
  const a = base[i - 1];
  const b = base[i % N];
  const t = i / N;
  const a2 = 2 * Math.PI * t;
  let kmh = 19.35 + 4.2 * Math.sin(4 * a2 + 1.2) + 2.1 * Math.sin(11 * a2);
  if (i >= 300 && i <= 306) kmh = 53.7;
  if (i >= 760 && i <= 772) kmh = 8.5; // 补给点慢下来
  segments.push({ a, b, km: haversineKm(a, b), kmh });
}

let clock = START.getTime();
const points = [];
for (let i = 0; i < N; i += 1) {
  const seg = segments[i];
  const t = i / N;
  const a = 2 * Math.PI * t;

  const ele =
    27 +
    51 * Math.sin(3 * a + 0.6) +
    46 * Math.sin(7 * a + 2.1) +
    27 * Math.sin(15 * a) +
    19 * Math.exp(-(((t - 0.43) / 0.028) ** 2));

  const hr = Math.round(
    138 +
      11 * Math.sin(5 * a + 1.3) +
      6 * Math.sin(17 * a) +
      21 * Math.exp(-(((t - 0.62) / 0.02) ** 2))
  );
  const temp = Math.round((19 + 4 * Math.sin(4 * a + 0.8) + 1.5 * Math.sin(11 * a)) * 10) / 10;
  const cad = Math.max(
    0,
    Math.round(79 + 11 * Math.sin(5 * a + 0.9) + 5 * Math.sin(13 * a))
  );

  points.push({
    lat: base[i].lat,
    lon: base[i].lon,
    ele: Math.max(6, Math.round(ele)),
    hr: Math.min(178, Math.max(105, hr)),
    temp,
    cad,
    time: new Date(clock),
  });

  clock += (seg.km / seg.kmh) * 3600 * 1000;
}

/* 闭合环线，最后一个点回到起点附近 */
points.push({
  ...points[0],
  time: new Date(clock),
});

const trkpts = points
  .map(
    (p) =>
      `      <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}">` +
      `<ele>${p.ele}</ele><time>${formatTime(p.time)}</time>` +
      `<extensions><gpxtpx:TrackPointExtension>` +
      `<gpxtpx:atemp>${p.temp}</gpxtpx:atemp>` +
      `<gpxtpx:hr>${p.hr}</gpxtpx:hr>` +
      `<gpxtpx:cad>${p.cad}</gpxtpx:cad>` +
      `</gpxtpx:TrackPointExtension></extensions></trkpt>`
  )
  .join("\n");

const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Track sample generator"
     xmlns="http://www.topografix.com/GPX/1/1"
     xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
  <metadata>
    <name>松山湖环湖</name>
    <time>${formatTime(START)}</time>
  </metadata>
  <trk>
    <name>松山湖</name>
    <type>cycling</type>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>
`;

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, gpx);
console.log(
  `wrote ${path.relative(root, outFile)} — ${points.length} points, ` +
    `${(fs.statSync(outFile).size / 1024).toFixed(0)} KB`
);
