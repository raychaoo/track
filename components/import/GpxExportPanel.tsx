"use client";

import { useMemo, useRef, useState } from "react";
import { Check, FolderDown, Loader2, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SPORT_LABEL } from "@/lib/format";
import type { Sport } from "@/lib/types";
import { cn } from "@/lib/utils";
import { createZip, type ZipEntry } from "@/lib/zip/store";

export interface GpxExportItem {
  slug: string;
  title: string;
  sport: Sport;
  startedAt: string;
  distanceKm: number;
}

const SPORT_DOT: Record<string, string> = {
  cycling: "bg-cycling",
  hiking: "bg-hiking",
  other: "bg-other",
};

/** 同时取回几条：4 条并发已经能跑满带宽，再多只会挤爆浏览器连接池 */
const CONCURRENCY = 4;
const MAX_BATCH = 200;

function safeName(value: string): string {
  return (
    value
      .replace(/[\\/:*?"<>|]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 60) || "activity"
  );
}

function uniqueName(base: string, used: Set<string>): string {
  let name = `${base}.gpx`;
  let index = 2;
  while (used.has(name)) {
    name = `${base}-${index}.gpx`;
    index += 1;
  }
  used.add(name);
  return name;
}

/**
 * 批量导出：勾选活动 → 逐条取回 GPX → **在浏览器里打包 zip**。
 *
 * 为什么不在服务端打包：Cloudflare 免费套餐只有 10ms CPU/请求，
 * 而 zip 的 CRC32 要逐字节跑一遍（82 条约 25MB，纯 JS 要几十上百毫秒），
 * 必然触发 Error 1102。现在每个 GPX 请求只是一次 R2 流式转发，
 * 压缩与 CRC 都落在用户的浏览器上，Worker 侧成本接近于零。
 */
export function GpxExportPanel({ items }: { items: GpxExportItem[] }) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const cancelRef = useRef(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.startedAt.includes(q) ||
        SPORT_LABEL[item.sport]?.includes(q)
    );
  }, [items, query]);

  const allFilteredPicked =
    filtered.length > 0 && filtered.every((item) => picked.has(item.slug));

  function toggle(slug: string) {
    if (pending) return;
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
    setNote(null);
  }

  function toggleAll() {
    if (pending) return;
    setPicked((current) => {
      const next = new Set(current);
      if (allFilteredPicked) filtered.forEach((item) => next.delete(item.slug));
      else filtered.forEach((item) => next.add(item.slug));
      return next;
    });
    setNote(null);
  }

  async function exportZip() {
    if (!picked.size || pending) return;

    const selected = items
      .filter((item) => picked.has(item.slug))
      .slice(0, MAX_BATCH);

    cancelRef.current = false;
    setPending(true);
    setError(null);
    setNote(null);
    setProgress({ done: 0, total: selected.length });

    const encoder = new TextEncoder();
    const entries: ZipEntry[] = [];
    const used = new Set<string>();
    const manifest: string[] = [];
    let cursor = 0;
    let done = 0;
    let original = 0;
    let rebuilt = 0;
    let missing = 0;
    let authExpired = false;

    async function fetchOne(item: GpxExportItem) {
      let response: Response;
      try {
        response = await fetch(`/api/tracks/${item.slug}/gpx`, {
          headers: { accept: "application/gpx+xml" },
        });
      } catch {
        missing += 1;
        manifest.push(`${item.startedAt.slice(0, 10)}-${safeName(item.title)}.gpx\t取回失败`);
        return;
      }

      if (response.status === 401) {
        authExpired = true;
        cancelRef.current = true;
        return;
      }
      if (!response.ok) {
        missing += 1;
        manifest.push(`${item.startedAt.slice(0, 10)}-${safeName(item.title)}.gpx\t取回失败（${response.status}）`);
        return;
      }

      const bytes = new Uint8Array(await response.arrayBuffer());
      const isOriginal = response.headers.get("x-gpx-source") === "original";
      const name = uniqueName(
        `${item.startedAt.slice(0, 10)}-${safeName(item.title)}`,
        used
      );
      entries.push({ name, data: bytes });
      manifest.push(
        `${name}\t${isOriginal ? "原样（导入文件）" : "重建（库内轨迹）"}\t${item.distanceKm.toFixed(2)} km`
      );
      if (isOriginal) original += 1;
      else rebuilt += 1;
    }

    async function worker() {
      while (true) {
        const index = cursor;
        cursor += 1;
        if (index >= selected.length || cancelRef.current) return;
        await fetchOne(selected[index]);
        done += 1;
        setProgress({ done, total: selected.length });
      }
    }

    try {
      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, selected.length) }, worker)
      );

      if (authExpired) {
        setError("口令已失效，请重新在顶栏输入");
        return;
      }
      if (cancelRef.current) {
        setNote(`已取消（已取回 ${entries.length} 条，未生成 zip）`);
        return;
      }
      if (!entries.length) {
        setError("没有取回任何 GPX，请稍后重试");
        return;
      }

      const header = [
        "Track · GPX 批量导出",
        `共 ${entries.length} 条：原样 ${original} 条，重建 ${rebuilt} 条，缺失/失败 ${missing} 条`,
        "原样 = 导入时留存的原始文件；重建 = 由库内抽稀轨迹还原，时间轴按总时长均分近似。",
        "zip 由浏览器本地打包（store 模式，不压缩），不占用 Worker CPU。",
        "",
      ].join("\n");
      entries.push({
        name: "导出说明.txt",
        data: encoder.encode(`${header}\n${manifest.join("\n")}\n`),
      });

      const zip = createZip(entries);
      const url = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `track-gpx-${new Date().toISOString().slice(0, 10)}.zip`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setNote(
        `已打包 ${entries.length - 1} 条（原样 ${original} / 重建 ${rebuilt}${
          missing ? ` / 失败 ${missing}` : ""
        }）`
      );
    } catch {
      setError("打包出错，请重试");
    } finally {
      setPending(false);
      setProgress(null);
    }
  }

  const statusText = error ? (
    <span className="text-destructive">{error}</span>
  ) : pending && progress ? (
    <span className="text-brand-ink">
      正在取回 {progress.done}/{progress.total} · 压缩在浏览器完成，不占服务器 CPU
    </span>
  ) : note ? (
    <span className="text-hiking">{note}</span>
  ) : picked.size ? (
    `已选 ${picked.size} 条 · 打包后为 zip`
  ) : (
    "未选择任何活动"
  );

  return (
    <section
      id="export"
      aria-labelledby="export-heading"
      className="scroll-mt-28 rounded-[26px] border border-border/80 bg-card p-[18px] shadow-[var(--shadow-card)] max-sm:rounded-[20px] max-sm:p-4"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-9 flex-none place-items-center rounded-xl bg-[var(--brand-soft)] text-brand-ink">
            <FolderDown className="size-4.5" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 id="export-heading" className="text-[14.5px] font-semibold tracking-[-0.01em]">
              批量导出 GPX
            </h2>
            <p className="mt-0.5 text-[10.5px] leading-relaxed text-muted-foreground">
              逐条取回原文件后在本地打包成 zip；每条都是导入时留存的原始文件，缺失时按库内轨迹重建。
            </p>
          </div>
        </div>
        <span className="rounded-full border border-border/70 bg-secondary/50 px-2.5 py-1 text-[9.5px] font-semibold whitespace-nowrap text-muted-foreground">
          共 {items.length} 条
        </span>
      </header>

      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        <div className="flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-full border border-border/80 bg-secondary/40 px-3 transition-colors focus-within:border-brand/45 focus-within:bg-card">
          <Search className="size-3.5 flex-none text-muted-foreground" aria-hidden="true" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="按名称 / 日期 / 运动类型筛选"
            aria-label="筛选要导出的轨迹"
            disabled={pending}
            className="h-full min-w-0 flex-1 bg-transparent text-[11.5px] outline-none placeholder:text-muted-foreground/70 disabled:opacity-60"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="清空筛选"
              className="grid size-4 flex-none place-items-center rounded-full text-muted-foreground hover:text-foreground"
            >
              <X className="size-3" />
            </button>
          ) : null}
        </div>

        <button
          type="button"
          onClick={toggleAll}
          disabled={!filtered.length || pending}
          className="h-8 flex-none rounded-full border border-border/80 bg-card px-3 text-[11px] font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
        >
          {allFilteredPicked ? "取消全选" : `全选 ${filtered.length}`}
        </button>
        <button
          type="button"
          onClick={() => setPicked(new Set())}
          disabled={!picked.size || pending}
          className="h-8 flex-none rounded-full border border-border/80 bg-card px-3 text-[11px] font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
        >
          清空
        </button>
      </div>

      <div className="mt-2.5 max-h-[320px] overflow-y-auto overscroll-contain rounded-2xl border border-border/60 max-sm:max-h-[260px]">
        {filtered.length ? (
          <ul className="divide-y divide-border/50">
            {filtered.map((item) => {
              const checked = picked.has(item.slug);
              return (
                <li key={item.slug}>
                  <label
                    className={cn(
                      "flex cursor-pointer items-center gap-2.5 px-3 py-2 transition-colors",
                      pending && "cursor-default opacity-70",
                      checked ? "bg-[var(--brand-soft)]/45" : "hover:bg-secondary/50"
                    )}
                  >
                    <span
                      className={cn(
                        "grid size-4 flex-none place-items-center rounded-[5px] border transition-colors",
                        checked
                          ? "border-brand bg-brand text-white"
                          : "border-border bg-card text-transparent"
                      )}
                      aria-hidden="true"
                    >
                      <Check className="size-3" strokeWidth={3} />
                    </span>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={pending}
                      onChange={() => toggle(item.slug)}
                      className="sr-only"
                    />
                    <span className={cn("size-1.5 flex-none rounded-full", SPORT_DOT[item.sport])} />
                    <span className="min-w-0 flex-1 truncate text-[12px] font-semibold">
                      {item.title}
                    </span>
                    <span className="flex-none text-[10px] tabular-nums text-muted-foreground">
                      {item.startedAt.slice(0, 10)}
                    </span>
                    <span className="w-[58px] flex-none text-right text-[10.5px] tabular-nums text-muted-foreground">
                      {item.distanceKm.toFixed(1)} km
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-4 py-8 text-center text-[11.5px] text-muted-foreground">
            没有匹配的轨迹，换个关键词试试
          </p>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[10px] leading-relaxed text-muted-foreground" role="status" aria-live="polite">
          {statusText}
        </p>
        <div className="flex items-center gap-2 max-sm:w-full">
          {pending ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                cancelRef.current = true;
              }}
              className="h-9 rounded-full px-4 text-[12px] font-semibold"
            >
              取消
            </Button>
          ) : null}
          <Button
            type="button"
            onClick={exportZip}
            disabled={!picked.size || pending}
            className="h-9 rounded-full px-4 text-[12px] font-semibold max-sm:flex-1"
          >
            {pending ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                打包中…
              </>
            ) : (
              <>
                <FolderDown className="size-3.5" /> 导出 ZIP（{picked.size}）
              </>
            )}
          </Button>
        </div>
      </div>
    </section>
  );
}
