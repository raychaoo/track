"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  CheckCircle2,
  Cpu,
  Database,
  FileDown,
  ImagePlus,
  Loader2,
  MapPin,
  Upload,
  X,
} from "lucide-react";
import { TrackMap } from "@/components/map/TrackMap";
import { PrivacyFields, type PrivacyValues } from "@/components/privacy/PrivacyFields";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { GpxStats } from "@/lib/gpx/parse";
import { buildGpxPreview } from "@/lib/gpx/preview";
import { encodePoints } from "@/lib/gpx/points-format";
import { formatTime } from "@/lib/format";
import { describeRoute } from "@/lib/geo/regions";
import type { GpxPreview, ImportConfirmResult } from "@/lib/import/types";
import { isAllowedImage } from "@/lib/photos/allowed";
import type { Sport } from "@/lib/types";
import { cn } from "@/lib/utils";

const SPORTS: { value: Sport; label: string }[] = [
  { value: "cycling", label: "骑行 · Cycling" },
  { value: "hiking", label: "徒步 · Hiking" },
  { value: "other", label: "其它 · Trail" },
];

const STEPS = [
  {
    no: "01",
    icon: FileDown,
    title: "从 Strava 导出",
    desc: "活动页右侧菜单 → Export GPX，下载原始轨迹。",
  },
  {
    no: "02",
    icon: Cpu,
    title: "本地解析与校验",
    desc: "即时计算里程、累计爬升、均速极速与心率区间。",
  },
  {
    no: "03",
    icon: Database,
    title: "写入记录",
    desc: "写入 D1 / R2，同时留存原始 GPX 供原样导出。",
  },
];

const MAX_GPX_BYTES = 25 * 1024 * 1024;
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const SAMPLE_FILE = { url: "/sample.gpx", name: "松山湖.gpx" };

interface FormState {
  title: string;
  sport: Sport;
  location: string;
  date: string;
  notes: string;
}

interface DoneState {
  slug: string;
  stats: GpxStats;
  photo: { saved: boolean; message?: string };
  gpxSource?: boolean;
}

function emptyForm(): FormState {
  return {
    title: "",
    sport: "cycling",
    location: "",
    date: new Date().toISOString().slice(0, 10),
    notes: "",
  };
}

/** 只改日期时保留原始出发时分与 UTC 偏移 */
function withDate(startedAt: string, date: string): string {
  if (!date) return startedAt;
  const rest = startedAt.slice(10);
  return rest.startsWith("T") ? `${date}${rest}` : `${date}T08:00:00+08:00`;
}

/** 上传前把全量点 gzip 掉：20 万点的 JSON 也能压到 1MB 出头 */
async function gzipJson(text: string): Promise<Blob> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Blob([await new Response(stream).arrayBuffer()], {
    type: "application/octet-stream",
  });
}

function speed(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function formatCount(value: number): string {
  return value.toLocaleString("en-US");
}

/**
 * 导入面板：三段式
 * 1) 上传条（整行、紧凑）；
 * 2) 两栏等高卡片——左边轨迹与解析结果，右边可编辑信息；
 * 3) 三步流程条（整行）。
 *
 * 旧版是「上传 + 三步说明」一栏、「预览 + 表单 + 提交」一栏，
 * 两栏内容量差太多，高度永远一高一矮；现在按「预览 / 编辑」重新分组，
 * 两个主卡片共享同一条基线，结束时各自用 mt-auto 收口。
 */
export function ImportPanel() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef(0);

  const [phase, setPhase] = useState<"idle" | "parsing" | "ready" | "saving" | "done">("idle");
  const [preview, setPreview] = useState<GpxPreview | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [photoDragging, setPhotoDragging] = useState(false);
  const [privacy, setPrivacy] = useState<PrivacyValues>({ hideStartM: 0, hideEndM: 0 });
  const [done, setDone] = useState<DoneState | null>(null);
  /** 导入前检测到的同路线（相似度 ≥95%），是否并入由用户决定 */
  const [match, setMatch] = useState<{ group: string; count: number; similarity: number } | null>(
    null
  );
  const [joinGroup, setJoinGroup] = useState(true);

  useEffect(() => {
    if (!photo) {
      setPhotoUrl(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  async function parseFile(nextFile: File) {
    if (!nextFile.name.toLowerCase().endsWith(".gpx")) {
      setError("只接受 .gpx 文件");
      return;
    }
    if (nextFile.size > MAX_GPX_BYTES) {
      setError("GPX 文件不能超过 25MB");
      return;
    }

    const ticket = requestRef.current + 1;
    requestRef.current = ticket;
    setPhase("parsing");
    setError(null);
    setNote(null);
    setDone(null);

    try {
      const xml = await nextFile.text();
      if (ticket !== requestRef.current) return;
      // 让「解析中」先画出来，再做同步解析（大文件解析是阻塞的）
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      if (ticket !== requestRef.current) return;

      // 解析在浏览器里完成：Worker 不再为一次导入跑 XML 解析（免费套餐 10ms CPU）
      const result = await buildGpxPreview(xml, nextFile.name);
      if (!result.ok) {
        setError(result.error);
        setPhase(preview ? "ready" : "idle");
        return;
      }
      const json = result.preview;

      setFile(nextFile);
      setPreview(json);
      setForm({
        title: json.title || nextFile.name.replace(/\.gpx$/i, ""),
        sport: json.suggestedSport ?? "cycling",
        location: json.location ?? "",
        date: json.startedAt.slice(0, 10),
        notes: `手动导入：${json.fileName}，原始 ${json.rawPointCount} 个 GPS 轨迹点。`,
      });
      // 相似路线匹配仍走服务端：签名在库里，客户端只传 96 点特征
      try {
        const matchRes = await fetch("/api/activities/match-group", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            sport: json.suggestedSport ?? "cycling",
            distanceKm: json.stats.distanceKm,
            sig: json.routeSig,
          }),
        });
        const matchJson = (await matchRes.json()) as {
          match: { group: string; count: number; similarity: number } | null;
        };
        if (ticket !== requestRef.current) return;
        setMatch(matchJson.match ?? null);
        setJoinGroup(Boolean(matchJson.match));
      } catch {
        setMatch(null);
        setJoinGroup(false);
      }
      if (ticket !== requestRef.current) return;
      setPhase("ready");
    } catch {
      if (ticket !== requestRef.current) return;
      setError("读取文件失败，请重试");
      setPhase(preview ? "ready" : "idle");
    }
  }

  function pickGpx(list: FileList | null) {
    if (!list?.length) return;
    if (list.length > 1) setNote("一次预览一条活动，已选择第一个文件");
    void parseFile(list[0]);
  }

  async function loadSample() {
    setError(null);
    setNote(null);
    try {
      const res = await fetch(SAMPLE_FILE.url, { cache: "no-store" });
      if (!res.ok) throw new Error("missing sample");
      const blob = await res.blob();
      await parseFile(new File([blob], SAMPLE_FILE.name, { type: "application/gpx+xml" }));
    } catch {
      setError("示例文件加载失败，请稍后重试");
    }
  }

  function pickPhoto(list: FileList | null) {
    const next = list?.[0];
    if (!next) return;
    if (!isAllowedImage(next.type)) {
      setError("活动图片只支持 JPG / PNG / WebP / GIF");
      return;
    }
    if (next.size > MAX_PHOTO_BYTES) {
      setError("活动图片不能超过 8MB");
      return;
    }
    setPhoto(next);
    setError(null);
  }

  function removePhoto() {
    setPhoto(null);
    if (photoInputRef.current) photoInputRef.current.value = "";
  }

  async function confirmImport() {
    if (!preview || !form.title.trim()) return;

    setPhase("saving");
    setError(null);

    const startedAt = withDate(preview.startedAt, form.date);
    const previewStats = preview.stats;
    // 城市边界数据按需加载：只有真的要落库时才反查一次
    const region = await describeRoute(preview.points);
    const payload = {
      title: form.title.trim(),
      sport: form.sport,
      location: form.location.trim() || null,
      startedAt,
      notes: form.notes.trim() || null,
      // 统计 / 分段 / 区间 / 轮廓 / 网格全部在浏览器里算好，服务端只校验
      stats: {
        ...previewStats,
        endedAt: previewStats.endedAt ? withDate(previewStats.endedAt, form.date) : null,
      },
      pointCount: preview.points.length,
      bounds: preview.bounds,
      routeSig: preview.routeSig,
      splits: preview.splits,
      hrZones: preview.hrZones,
      // 在浏览器里算：城市边界数据按需加载，服务端零开销
      region,
      // 列表页的三份紧凑几何，也在浏览器里算好（服务端零解析）
      preview: preview.preview,
      outline: preview.outline,
      cells: preview.cells,
      // 用户选择并入已有路线组时才带 group，否则服务端新建一组
      routeGroup: match && joinGroup ? match.group : null,
      gpxCreator: preview.creator,
      gpxName: preview.title,
      gpxType: preview.gpxType,
      // 导入时就可以设置访客视角的起 / 终点裁剪
      hideStartM: privacy.hideStartM,
      hideEndM: privacy.hideEndM,
    };

    const body = new FormData();
    body.set("payload", JSON.stringify(payload));
    // 全量点单独 gzip 上传：Worker 不解析、不复制，直接流式落 R2
    body.set("points", await gzipJson(encodePoints(preview.points)), "points.json.gz");
    if (photo) body.set("photo", photo);
    // 原始文件一起上传，服务端落到 R2：以后「导出 GPX」直接返回这份，逐字节一致
    if (file) body.set("source", file);

    try {
      const res = await fetch("/api/activities/import", { method: "POST", body });
      const json = (await res.json()) as ImportConfirmResult & { error?: string };
      if (!res.ok) {
        setError(json.error ?? "写入失败，请重试");
        setPhase("ready");
        return;
      }
      setDone({
        slug: json.slug,
        stats: json.stats,
        photo: json.photo,
        gpxSource: json.gpxSource,
      });
      setPhase("done");
      router.refresh();
    } catch {
      setError("网络错误，请重试");
      setPhase("ready");
    }
  }

  function reset() {
    requestRef.current += 1;
    setPhase("idle");
    setPreview(null);
    setFile(null);
    setForm(emptyForm());
    setPhoto(null);
    setDone(null);
    setError(null);
    setNote(null);
    setPrivacy({ hideStartM: 0, hideEndM: 0 });
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (photoInputRef.current) photoInputRef.current.value = "";
  }

  const stats = preview?.stats;
  const busy = phase === "parsing" || phase === "saving";

  const statusText =
    phase === "done"
      ? "已写入 Track，年度统计已更新"
      : phase === "parsing"
        ? "正在解析 GPX…"
        : phase === "saving"
          ? "正在写入 D1…"
          : preview
            ? "解析成功，可编辑右侧信息后写入"
            : "拖入 GPX 后会在这里校验并预览";

  const badge =
    phase === "done" && done
      ? `${done.stats.distanceKm.toFixed(2)} km`
      : phase === "parsing"
        ? "解析中"
        : preview
          ? `${formatCount(preview.pointCount)} pts`
          : "等待文件";

  const tiles = [
    {
      label: "总里程",
      value: stats ? stats.distanceKm.toFixed(2) : "—",
      unit: "km",
    },
    {
      label: "爬升 / 最高海拔",
      value: stats
        ? `${Math.round(stats.elevationGainM)} / ${stats.maxAltitudeM ?? "—"}`
        : "—",
      unit: "m",
    },
    {
      label: "均速 / 极速",
      value: stats ? `${speed(stats.avgSpeedKmh)} / ${speed(stats.maxSpeedKmh)}` : "—",
      unit: "km/h",
    },
    {
      label: "平均 / 最大心率",
      value: stats ? `${stats.avgHr ?? "—"} / ${stats.maxHr ?? "—"}` : "—",
      unit: "bpm",
    },
  ];

  const detailChips: string[] = [];
  if (preview && stats) {
    detailChips.push(
      `${formatTime(preview.startedAt)}${stats.endedAt ? ` → ${formatTime(stats.endedAt)}` : ""}`
    );
    if (stats.avgTempC !== null) {
      detailChips.push(
        `温度 ${stats.minTempC ?? "—"}–${stats.maxTempC ?? "—"}°C（均 ${stats.avgTempC}°C）`
      );
    }
    if (stats.avgCadence !== null) {
      detailChips.push(`踏频 ${stats.avgCadence} / ${stats.maxCadence ?? "—"} rpm`);
    }
    if (stats.avgPower !== null) {
      detailChips.push(`功率 ${stats.avgPower} / ${stats.maxPower ?? "—"} W`);
    }
    if (preview.creator) detailChips.push(`来源 ${preview.creator}`);
  }

  return (
    <div className="flex flex-col gap-4">
      {/* 1 · 上传条：整行，不再挤在左栏里撑高卡片 */}
      <section
        aria-label="上传 GPX"
        className="rounded-[24px] border border-border/80 bg-card p-3.5 shadow-[var(--shadow-card)] max-sm:rounded-[20px] max-sm:p-3"
      >
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(event) => {
            if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
            setDragging(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            pickGpx(event.dataTransfer.files);
          }}
          className={cn(
            "flex items-center gap-4 rounded-[18px] border border-dashed px-4 py-3.5 transition-colors max-sm:flex-col max-sm:items-stretch max-sm:gap-3",
            dragging
              ? "border-brand/70 bg-brand-soft/40"
              : "border-[color-mix(in_srgb,var(--brand)_28%,transparent)] bg-secondary/25"
          )}
        >
          <span className="grid size-12 flex-none place-items-center rounded-full bg-[var(--brand-soft)] text-brand-ink shadow-[0_0_0_8px_rgba(221,116,84,0.05)] max-sm:size-10">
            {phase === "parsing" ? (
              <Loader2 className="size-5 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="size-5" strokeWidth={1.7} aria-hidden="true" />
            )}
          </span>

          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold">把 .gpx 文件拖到这里</p>
            <p className="mt-0.5 text-[10.5px] leading-relaxed text-muted-foreground">
              支持 GPX 1.1 的 trkpt / ele / time，以及 Garmin & Strava 的 gpxtpx 心率、踏频、温度扩展。
            </p>
            {file ? (
              <p className="mt-1.5 inline-flex max-w-full items-center gap-1.5 rounded-full bg-card px-2.5 py-1 text-[10px] text-muted-foreground shadow-[var(--shadow-soft)]">
                <span className="truncate">{file.name}</span>
                <span className="flex-none text-muted-foreground/70">
                  {preview
                    ? `${formatCount(preview.rawPointCount)} 原始点`
                    : `${Math.max(0, Math.round(file.size / 1024))} KB`}
                </span>
              </p>
            ) : null}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".gpx,application/gpx+xml"
            onChange={(event) => pickGpx(event.target.files)}
            className="hidden"
          />

          <div className="flex flex-none items-center gap-2 max-sm:justify-end">
            <Button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-8 rounded-full px-4 text-[11.5px] shadow-[0_8px_20px_-10px_rgba(221,116,84,0.95)]"
            >
              选择文件
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={loadSample}
              disabled={phase === "parsing"}
              className="h-8 rounded-full border-border/80 bg-card px-4 text-[11.5px]"
            >
              载入示例
            </Button>
          </div>
        </div>
      </section>

      {/* 2 · 两栏等高：左 = 解析结果，右 = 可编辑信息 */}
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.04fr)] items-stretch gap-4 max-lg:grid-cols-1">
        {/* 左：解析结果 */}
        <section className="flex h-full flex-col rounded-[26px] border border-border/80 bg-card p-[18px] shadow-[var(--shadow-card)] max-sm:rounded-[20px] max-sm:p-4">
          <header className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-[14.5px] font-semibold tracking-[-0.01em]">解析预览</h2>
              <p className="mt-0.5 text-[10.5px] leading-relaxed text-muted-foreground">
                {statusText}
              </p>
            </div>
            <span className="flex-none rounded-full border border-border/70 bg-secondary/50 px-2.5 py-1 text-[9.5px] font-semibold whitespace-nowrap text-muted-foreground">
              {badge}
            </span>
          </header>

          {error ? (
            <p className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-[11px] text-destructive">
              {error}
            </p>
          ) : null}
          {note ? (
            <p className="mt-3 rounded-lg bg-brand-soft/60 px-3 py-2 text-[11px] text-brand-ink">
              {note}
            </p>
          ) : null}

          <div className="relative mt-3.5 h-[268px] overflow-hidden rounded-2xl border border-border/70 bg-surface-2 max-sm:h-[210px]">
            {preview ? (
              <TrackMap
                key={`${preview.fileName}-${form.sport}`}
                routes={[
                  {
                    slug: "import-preview",
                    sport: form.sport,
                    title: form.title,
                    points: preview.points,
                  },
                ]}
                variant="single"
              />
            ) : (
              <div className="grid h-full place-items-center">
                <div className="text-center">
                  <MapPin
                    className="mx-auto size-5 text-muted-foreground/55"
                    strokeWidth={1.7}
                    aria-hidden="true"
                  />
                  <p className="mt-1.5 text-[10.5px] text-muted-foreground">轨迹地图预览</p>
                </div>
              </div>
            )}

            {phase === "parsing" ? (
              <div className="absolute inset-0 z-10 grid place-items-center bg-card/55 backdrop-blur-[1px]">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card px-2.5 py-1 text-[10px] font-semibold text-muted-foreground">
                  <Loader2 className="size-3 animate-spin" />
                  解析轨迹
                </span>
              </div>
            ) : null}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            {tiles.map((tile) => (
              <div key={tile.label} className="rounded-xl bg-secondary/55 px-3 py-2">
                <div className="text-[9.5px] text-muted-foreground">{tile.label}</div>
                <div className="mt-0.5 flex items-baseline gap-0.5 text-[13px] font-semibold tracking-[-0.01em] tabular-nums">
                  {tile.value}
                  <i className="text-[8.5px] font-medium not-italic text-muted-foreground">
                    {tile.unit}
                  </i>
                </div>
              </div>
            ))}
          </div>

          {detailChips.length ? (
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[9.5px] tabular-nums text-muted-foreground">
              {detailChips.map((chip) => (
                <span key={chip}>{chip}</span>
              ))}
            </div>
          ) : null}

          {/* 底部说明用 mt-auto 收口，两栏等高时不会留下突兀的空档 */}
          <div className="mt-auto pt-3">
            {match ? (
              <label className="flex items-start gap-2 rounded-xl border border-border/70 bg-secondary/40 px-3 py-2 text-[11.5px] leading-relaxed">
                <input
                  type="checkbox"
                  checked={joinGroup}
                  onChange={(event) => setJoinGroup(event.target.checked)}
                  className="mt-0.5 size-3.5 accent-[var(--brand)]"
                />
                <span>
                  检测到同一条路线（已有 {match.count} 条，相似度{" "}
                  {(match.similarity * 100).toFixed(0)}%）——并入这一组
                </span>
              </label>
            ) : preview ? (
              <p className="rounded-xl border border-dashed border-border/70 px-3 py-2 text-[11.5px] text-muted-foreground">
                没有找到相似度 ≥95% 的已有路线，将作为新的一组
              </p>
            ) : (
              <p className="rounded-xl border border-dashed border-border/70 px-3 py-2 text-[11.5px] text-muted-foreground">
                拖入文件后，这里会显示同路线匹配结果；原始 GPX 会同时留档，供日后原样导出。
              </p>
            )}
          </div>
        </section>

        {/* 右：可编辑信息 */}
        <section className="flex h-full flex-col rounded-[26px] border border-border/80 bg-card p-[18px] shadow-[var(--shadow-card)] max-sm:rounded-[20px] max-sm:p-4">
          <header className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-[14.5px] font-semibold tracking-[-0.01em]">
                {phase === "done" ? "导入完成" : "活动信息"}
              </h2>
              <p className="mt-0.5 text-[10.5px] leading-relaxed text-muted-foreground">
                {phase === "done"
                  ? "统计已刷新，可以继续导入下一条。"
                  : "名称、类型、地点与日期会写进 D1，之后可随时编辑。"}
              </p>
            </div>
            {phase === "done" ? (
              <span className="flex-none rounded-full bg-hiking/15 px-2.5 py-1 text-[9.5px] font-semibold text-hiking">
                已写入
              </span>
            ) : null}
          </header>

          {phase === "done" && done ? (
            <div className="flex flex-1 flex-col items-center justify-center px-4 py-8 text-center">
              <span className="grid size-14 place-items-center rounded-full bg-hiking/15 text-hiking">
                <CheckCircle2 className="size-7" strokeWidth={1.8} aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.01em]">已写入 Track</h3>
              <p className="mt-1.5 max-w-[330px] text-[11.5px] leading-relaxed text-muted-foreground">
                {done.stats.distanceKm.toFixed(2)} km · 爬升{" "}
                {Math.round(done.stats.elevationGainM)} m
                {done.photo.saved ? " · 图片已保存到 R2" : ""}
                {done.gpxSource ? " · 原始 GPX 已留档" : ""}
              </p>
              {done.photo.message ? (
                <p className="mt-1.5 text-[10.5px] text-brand-ink">{done.photo.message}</p>
              ) : null}
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <Button asChild className="rounded-full">
                  <Link href={`/tracks/${done.slug}`}>查看活动</Link>
                </Button>
                <Button type="button" variant="outline" className="rounded-full" onClick={reset}>
                  继续导入
                </Button>
              </div>
            </div>
          ) : (
            <div className="mt-3.5 flex flex-1 flex-col">
              <div className="grid grid-cols-2 gap-x-3.5 gap-y-3 max-sm:grid-cols-1">
                <Field label="活动名称" className="col-span-2">
                  <input
                    value={form.title}
                    onChange={(event) => setForm((state) => ({ ...state, title: event.target.value }))}
                    disabled={!preview}
                    placeholder="解析后自动填入"
                    maxLength={120}
                    className={INPUT}
                  />
                </Field>

                <Field label="运动类型">
                  <Select
                    value={form.sport}
                    onValueChange={(value) => setForm((state) => ({ ...state, sport: value as Sport }))}
                    disabled={!preview}
                  >
                    <SelectTrigger className="h-[34px] w-full rounded-[10px] border-transparent bg-secondary/60 px-3 text-[12.5px] shadow-none focus:ring-2 focus:ring-ring/30 disabled:opacity-60">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl">
                      {SPORTS.map((sport) => (
                        <SelectItem
                          key={sport.value}
                          value={sport.value}
                          className="rounded-lg text-[12.5px]"
                        >
                          {sport.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>

                <Field label="活动日期">
                  <input
                    type="date"
                    value={form.date}
                    onChange={(event) => setForm((state) => ({ ...state, date: event.target.value }))}
                    disabled={!preview}
                    className={cn(
                      INPUT,
                      "[&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-55"
                    )}
                  />
                </Field>

                <Field label="活动地点" className="col-span-2">
                  <input
                    value={form.location}
                    onChange={(event) =>
                      setForm((state) => ({ ...state, location: event.target.value }))
                    }
                    disabled={!preview}
                    placeholder="例如 东莞 · 松山湖"
                    maxLength={120}
                    className={INPUT}
                  />
                </Field>

                <Field label="活动描述" className="col-span-2">
                  <textarea
                    value={form.notes}
                    onChange={(event) => setForm((state) => ({ ...state, notes: event.target.value }))}
                    disabled={!preview}
                    rows={3}
                    maxLength={2000}
                    placeholder="记录天气、路线、补给或身体感受"
                    className={cn(INPUT, "h-auto min-h-[78px] resize-none py-2 leading-relaxed")}
                  />
                </Field>

                <div className="col-span-2">
                  <div className="mb-1.5 flex items-center justify-between gap-3">
                    <span className="text-[10px] font-medium text-muted-foreground">
                      隐私裁剪 <span className="text-muted-foreground/70">· 访客视角</span>
                    </span>
                  </div>
                  <PrivacyFields
                    value={privacy}
                    onChange={setPrivacy}
                    disabled={!preview}
                  />
                </div>

                <div className="col-span-2">
                  <div className="mb-1.5 flex items-center justify-between gap-3">
                    <span className="text-[10px] font-medium text-muted-foreground">
                      活动图片 <span className="text-muted-foreground/70">· 可选</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      disabled={!preview}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-brand-ink transition-opacity hover:opacity-75 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ImagePlus className="size-3" aria-hidden="true" /> 选择图片
                    </button>
                  </div>

                  <div
                    onDragOver={(event) => {
                      event.preventDefault();
                      if (preview) setPhotoDragging(true);
                    }}
                    onDragLeave={() => setPhotoDragging(false)}
                    onDrop={(event) => {
                      event.preventDefault();
                      setPhotoDragging(false);
                      if (preview) pickPhoto(event.dataTransfer.files);
                    }}
                    className={cn(
                      "flex min-h-[44px] items-center justify-center gap-2.5 rounded-[10px] border border-dashed px-3 py-1.5 transition-colors",
                      photoDragging
                        ? "border-brand/70 bg-brand-soft/35"
                        : "border-border/80 bg-secondary/25"
                    )}
                  >
                    {photo && photoUrl ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={photoUrl}
                          alt="活动图片预览"
                          className="size-8 flex-none rounded-md object-cover"
                        />
                        <span className="min-w-0 flex-1 truncate text-[10.5px] text-foreground/70">
                          {photo.name}
                        </span>
                        <button
                          type="button"
                          onClick={removePhoto}
                          aria-label="移除活动图片"
                          className="grid size-5 flex-none place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                        >
                          <X className="size-3.5" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => photoInputRef.current?.click()}
                        disabled={!preview}
                        className="w-full text-center text-[10.5px] text-muted-foreground transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        拖拽图片到这里，或点击「+ 选择图片」
                      </button>
                    )}
                  </div>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={(event) => pickPhoto(event.target.files)}
                    className="hidden"
                  />
                </div>
              </div>

              {busy ? (
                <div className="mt-3 flex items-center gap-2 rounded-xl bg-secondary/60 px-3 py-2 text-[11.5px] font-medium">
                  <span className="size-3 animate-spin rounded-full border-2 border-brand/30 border-t-brand" />
                  {phase === "parsing" ? "解析 GPX、计算省市与路线相似度…" : "正在写入 D1…"}
                </div>
              ) : null}

              <div className="mt-auto pt-3.5">
                <Button
                  type="button"
                  onClick={confirmImport}
                  disabled={!preview || !form.title.trim() || busy}
                  className="h-10 w-full rounded-[11px] text-[12.5px] font-semibold shadow-[0_12px_30px_-16px_rgba(221,116,84,0.95)]"
                >
                  {phase === "saving" ? (
                    <>
                      <Loader2 className="size-4 animate-spin" /> 写入中…
                    </>
                  ) : (
                    "确认导入并更新统计"
                  )}
                </Button>
                <p className="mt-2 text-center text-[9.5px] text-muted-foreground">
                  原始 GPX 会一并留存，之后可在「批量导出」里原样取回
                </p>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* 3 · 流程条：整行三列，不再把左卡片撑高 */}
      <section
        aria-label="导入流程"
        className="rounded-[24px] border border-border/80 bg-card px-[18px] py-3.5 shadow-[var(--shadow-card)] max-sm:px-4"
      >
        <ol className="grid grid-cols-3 gap-4 max-sm:grid-cols-1 max-sm:gap-0">
          {STEPS.map((step, index) => {
            const Icon = step.icon;
            return (
              <li
                key={step.no}
                className={cn(
                  "flex items-start gap-3",
                  index > 0 && "max-sm:mt-3 max-sm:border-t max-sm:border-border/50 max-sm:pt-3"
                )}
              >
                <span className="mt-0.5 grid size-7 flex-none place-items-center rounded-full border border-border/80 bg-secondary/30 text-[9px] font-semibold text-muted-foreground">
                  {step.no}
                </span>
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[11.5px] font-semibold">
                    <Icon className="size-3.5 text-brand-ink" strokeWidth={1.8} aria-hidden="true" />
                    {step.title}
                  </p>
                  <p className="mt-0.5 text-[10.5px] leading-relaxed text-muted-foreground">
                    {step.desc}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}

const INPUT =
  "h-[34px] w-full rounded-[10px] border border-transparent bg-secondary/60 px-3 text-[12.5px] text-foreground outline-none transition-[background-color,box-shadow,border-color] placeholder:text-muted-foreground/70 focus:border-border/80 focus:bg-card focus:ring-2 focus:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-60";

function Field({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={cn("block min-w-0", className)}>
      <span className="mb-1.5 block text-[10px] font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
