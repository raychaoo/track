"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, ImagePlus, Loader2, MapPin, Upload, X } from "lucide-react";
import { TrackMap } from "@/components/map/TrackMap";
import { PrivacyFields } from "@/components/privacy/PrivacyFields";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { GpxStats } from "@/lib/gpx/parse";
import { formatTime } from "@/lib/format";
import { describeRoute } from "@/lib/geo/regions";
import type { GpxPreview, ImportConfirmResult } from "@/lib/import/types";
import { isAllowedImage } from "@/lib/photos/allowed";
import type { Sport } from "@/lib/types";
import { cn } from "@/lib/utils";

const SPORTS: { value: Sport; label: string }[] = [
  { value: "cycling", label: "骑行 · Cycling" },
  { value: "hiking", label: "徒步 · Hiking" },
  { value: "other", label: "越野 · Trail" },
];

const STEPS = [
  {
    no: "01",
    title: "从 Strava 导出",
    desc: "活动页右侧菜单 → Export GPX，下载原始轨迹。",
  },
  {
    no: "02",
    title: "本地解析与校验",
    desc: "即时计算里程、累计爬升、均速极速与心率区间。",
  },
  {
    no: "03",
    title: "写入记录",
    desc: "正式写入 Cloudflare D1 / R2，并按年度汇总。",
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
  /** 访客视角的起 / 终点隐藏距离（米，0 = 不隐藏） */
  hideStartM: number;
  hideEndM: number;
}

interface DoneState {
  slug: string;
  stats: GpxStats;
  photo: { saved: boolean; message?: string };
}

function emptyForm(): FormState {
  return {
    title: "",
    sport: "cycling",
    location: "",
    date: new Date().toISOString().slice(0, 10),
    notes: "",
    hideStartM: 0,
    hideEndM: 0,
  };
}

/** 只改日期时保留原始出发时分与 UTC 偏移 */
function withDate(startedAt: string, date: string): string {
  if (!date) return startedAt;
  const rest = startedAt.slice(10);
  return rest.startsWith("T") ? `${date}${rest}` : `${date}T08:00:00+08:00`;
}

function speed(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function formatCount(value: number): string {
  return value.toLocaleString("en-US");
}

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
      const body = new FormData();
      body.set("file", nextFile);
      const res = await fetch("/api/activities/preview", { method: "POST", body });
      const json = (await res.json()) as GpxPreview & { error?: string };
      if (ticket !== requestRef.current) return;

      if (!res.ok) {
        setError(json.error ?? "解析失败，请检查 GPX 文件");
        setPhase(preview ? "ready" : "idle");
        return;
      }

      setFile(nextFile);
      setPreview(json);
      setForm({
        title: json.title || nextFile.name.replace(/\.gpx$/i, ""),
        sport: json.suggestedSport ?? "cycling",
        location: json.location ?? "",
        date: json.startedAt.slice(0, 10),
        notes: `手动导入：${json.fileName}，原始 ${json.rawPointCount} 个 GPS 轨迹点。`,
        hideStartM: 0,
        hideEndM: 0,
      });
      // 解析完再算一次「像不像已有路线」；这一步也在 loading 里，避免用户以为卡住
      try {
        const matchRes = await fetch("/api/activities/match-group", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            sport: json.suggestedSport ?? "cycling",
            distanceKm: json.stats.distanceKm,
            points: json.points,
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
      setError("解析请求失败，请重试");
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
      await parseFile(
        new File([blob], SAMPLE_FILE.name, { type: "application/gpx+xml" })
      );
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

    const payload = {
      title: form.title.trim(),
      sport: form.sport,
      location: form.location.trim() || null,
      startedAt: withDate(preview.startedAt, form.date),
      notes: form.notes.trim() || null,
      points: preview.points,
      // 在浏览器里算：城市边界数据随导入页一起加载，服务端零开销
      region: describeRoute(preview.points),
      // 原始经纬度，不做抽稀：落库的几何要和源文件对得上
      overview: preview.points.map((point) => [point[0], point[1]] as [number, number]),
      // 用户选择并入已有路线组时才带 group，否则服务端新建一组
      routeGroup: match && joinGroup ? match.group : null,
      gpxCreator: preview.creator,
      gpxName: preview.title,
      gpxType: preview.gpxType,
      // 隐私裁剪：只存配置，实际裁剪由访客端的客户端视图完成
      hideStartM: form.hideStartM,
      hideEndM: form.hideEndM,
    };

    const body = new FormData();
    body.set("payload", JSON.stringify(payload));
    if (photo) body.set("photo", photo);

    try {
      const res = await fetch("/api/activities/import", { method: "POST", body });
      const json = (await res.json()) as ImportConfirmResult & { error?: string };
      if (!res.ok) {
        setError(json.error ?? "写入失败，请重试");
        setPhase("ready");
        return;
      }
      setDone({ slug: json.slug, stats: json.stats, photo: json.photo });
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
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (photoInputRef.current) photoInputRef.current.value = "";
  }

  const stats = preview?.stats;
  const statusText =
    phase === "done"
      ? "已写入 Track，年度统计已更新"
      : phase === "parsing"
        ? "正在解析 GPX…"
        : phase === "saving"
          ? "正在写入 D1…"
          : preview
            ? "解析成功，可编辑名称、描述与图片后写入 Track"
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
    <div className="grid grid-cols-[minmax(0,0.92fr)_minmax(0,1fr)] items-start gap-4 max-lg:grid-cols-1">
      {/* 左：上传 + 流程说明 */}
      <section className="rounded-[26px] border border-border/80 bg-card p-[18px] shadow-[var(--shadow-card)] max-sm:rounded-[20px] max-sm:p-3.5">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(e) => {
            if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
            setDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            pickGpx(e.dataTransfer.files);
          }}
          className={cn(
            "rounded-[18px] border border-dashed px-6 py-9 text-center transition-colors max-sm:px-4",
            dragging
              ? "border-brand/70 bg-brand-soft/40"
              : "border-[color-mix(in_srgb,var(--brand)_28%,transparent)] bg-secondary/25"
          )}
        >
          <span className="mx-auto grid size-16 place-items-center rounded-full bg-[var(--brand-soft)] text-brand-ink shadow-[0_0_0_9px_rgba(221,116,84,0.05)]">
            {phase === "parsing" ? (
              <Loader2 className="size-6 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="size-6" strokeWidth={1.7} aria-hidden="true" />
            )}
          </span>

          <p className="mt-5 text-[13px] font-semibold">把 .gpx 文件拖到这里</p>
          <p className="mx-auto mt-1.5 max-w-[350px] text-[10.5px] leading-relaxed text-muted-foreground">
            支持 GPX1.1：解析 trkpt / ele / time，以及 Garmin / Strava 的 gpxtpx:hr
            心率扩展。
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept=".gpx,application/gpx+xml"
            onChange={(e) => pickGpx(e.target.files)}
            className="hidden"
          />

          <div className="mt-4 flex items-center justify-center gap-2.5">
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

          {file ? (
            <p className="mt-3 truncate text-[10px] text-muted-foreground">
              {file.name}
              {preview
                ? ` · ${formatCount(preview.rawPointCount)} 个原始点`
                : ` · ${Math.max(0, Math.round(file.size / 1024))} KB`}
            </p>
          ) : null}
        </div>

        <ol className="mt-3 px-1">
          {STEPS.map((step, index) => (
            <li
              key={step.no}
              className={cn(
                "grid grid-cols-[26px_minmax(0,1fr)] gap-3 py-3",
                index > 0 && "border-t border-border/50"
              )}
            >
              <span className="mt-0.5 grid size-[22px] place-items-center rounded-full border border-border/80 bg-secondary/30 text-[9px] font-semibold text-muted-foreground">
                {step.no}
              </span>
              <div>
                <p className="text-[11.5px] font-semibold">{step.title}</p>
                <p className="mt-0.5 text-[10.5px] leading-relaxed text-muted-foreground">
                  {step.desc}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* 右：预览 + 可编辑元数据 */}
      <section className="rounded-[26px] border border-border/80 bg-card p-[18px] shadow-[var(--shadow-card)] max-sm:rounded-[20px] max-sm:p-4">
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

        {phase === "done" && done ? (
          <div className="flex min-h-[440px] flex-col items-center justify-center px-4 text-center">
            <span className="grid size-14 place-items-center rounded-full bg-hiking/15 text-hiking">
              <CheckCircle2 className="size-7" strokeWidth={1.8} aria-hidden="true" />
            </span>
            <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.01em]">已写入 Track</h3>
            <p className="mt-1.5 max-w-[330px] text-[11.5px] leading-relaxed text-muted-foreground">
              {done.stats.distanceKm.toFixed(2)} km · 爬升{" "}
              {Math.round(done.stats.elevationGainM)} m
              {done.photo.saved ? " · 图片已保存到 R2" : ""}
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
          <>
            <div className="relative mt-3.5 h-[134px] overflow-hidden rounded-xl border border-border/70 bg-surface-2">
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

            <div className="mt-3.5 grid grid-cols-2 gap-x-3.5 gap-y-3">
              <Field label="活动名称">
                <input
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  disabled={!preview}
                  placeholder="解析后自动填入"
                  maxLength={120}
                  className={INPUT}
                />
              </Field>

              <Field label="运动类型">
                <Select
                  value={form.sport}
                  onValueChange={(value) =>
                    setForm((f) => ({ ...f, sport: value as Sport }))
                  }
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

              <Field label="活动地点">
                <input
                  value={form.location}
                  onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
                  disabled={!preview}
                  placeholder="例如 东莞 · 松山湖"
                  maxLength={120}
                  className={INPUT}
                />
              </Field>

              <Field label="活动日期">
                <input
                  type="date"
                  value={form.date}
                  onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
                  disabled={!preview}
                  className={cn(
                    INPUT,
                    "[&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-55"
                  )}
                />
              </Field>

              <Field label="活动描述" className="col-span-2">
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  disabled={!preview}
                  rows={3}
                  maxLength={2000}
                  placeholder="记录天气、路线、补给或身体感受"
                  className={cn(INPUT, "h-auto min-h-[72px] resize-none py-2 leading-relaxed")}
                />
              </Field>

              <div className="col-span-2 rounded-xl border border-border/60 bg-secondary/25 px-3 py-2.5">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-medium text-muted-foreground">
                    隐私裁剪 · 访客视角
                  </span>
                  <span className="text-[9.5px] text-muted-foreground/80">
                    导入后也能在详情页修改
                  </span>
                </div>
                <PrivacyFields
                  value={{ hideStartM: form.hideStartM, hideEndM: form.hideEndM }}
                  onChange={(next) => setForm((f) => ({ ...f, ...next }))}
                  disabled={!preview}
                />
              </div>

              {(phase === "parsing" || phase === "saving") && (
                <div className="col-span-2 flex items-center gap-2 rounded-xl bg-secondary/60 px-3 py-2 text-[11.5px] font-medium">
                  <span className="size-3 animate-spin rounded-full border-2 border-brand/30 border-t-brand" />
                  {phase === "parsing" ? "解析 GPX、计算省市与路线相似度…" : "正在写入 D1…"}
                </div>
              )}

              <div className="col-span-2">
                {match ? (
                  <label className="flex items-start gap-2 rounded-xl border border-border/70 bg-secondary/40 px-3 py-2 text-[11.5px] leading-relaxed">
                    <input
                      type="checkbox"
                      checked={joinGroup}
                      onChange={(e) => setJoinGroup(e.target.checked)}
                      className="mt-0.5 size-3.5 accent-brand"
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
                ) : null}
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
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (preview) setPhotoDragging(true);
                  }}
                  onDragLeave={() => setPhotoDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setPhotoDragging(false);
                    if (preview) pickPhoto(e.dataTransfer.files);
                  }}
                  className={cn(
                    "flex min-h-[42px] items-center justify-center gap-2.5 rounded-[10px] border border-dashed px-3 py-1.5 transition-colors",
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
                  onChange={(e) => pickPhoto(e.target.files)}
                  className="hidden"
                />
              </div>
            </div>

            <div className="mt-3.5 grid grid-cols-4 gap-2 max-sm:grid-cols-2">
              {tiles.map((tile) => (
                <div key={tile.label} className="rounded-[10px] bg-secondary/55 px-3 py-2">
                  <div className="text-[9px] text-muted-foreground">{tile.label}</div>
                  <div className="mt-0.5 flex items-baseline gap-0.5 text-[12.5px] font-semibold tracking-[-0.01em] tabular-nums">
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

            <Button
              type="button"
              onClick={confirmImport}
              disabled={!preview || !form.title.trim() || phase === "saving" || phase === "parsing"}
              className="mt-3.5 h-10 w-full rounded-[11px] text-[12.5px] font-semibold shadow-[0_12px_30px_-16px_rgba(221,116,84,0.95)]"
            >
              {phase === "saving" ? (
                <>
                  <Loader2 className="size-4 animate-spin" /> 写入中…
                </>
              ) : (
                "确认导入并更新统计"
              )}
            </Button>
          </>
        )}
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
