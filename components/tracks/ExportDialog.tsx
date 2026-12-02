"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Props {
  slug: string;
  hasHr: boolean;
}

/** 导出 GPX：可剥离心率 / 时间，并可模糊起终点 */
export function ExportDialog({ slug, hasHr }: Props) {
  const [open, setOpen] = useState(false);
  const [hr, setHr] = useState(false);
  const [time, setTime] = useState(true);
  const [fuzz, setFuzz] = useState(false);

  const href = `/api/tracks/${slug}/gpx?hr=${hr ? 1 : 0}&time=${time ? 1 : 0}&fuzz=${fuzz ? 1 : 0}`;

  return (
    <>
      <Button variant="outline" className="rounded-full" onClick={() => setOpen(true)}>
        <Download className="mr-1.5 size-3.5" />
        导出 GPX
      </Button>

      {open ? (
        <div
          className="fixed inset-0 z-[1000] grid place-items-center bg-black/35 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="导出 GPX"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-[420px] rounded-3xl border border-border/80 bg-card p-5 shadow-[var(--shadow-float)]"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-[15px] font-semibold">导出 GPX</h2>
            <p className="mt-1 mb-4 text-[11.5px] text-muted-foreground">
              轨迹抽稀到 15m 一点，导出前可以先剥掉隐私字段。
            </p>

            <div className="flex flex-col gap-2">
              <label className="flex items-center justify-between gap-3 rounded-xl bg-secondary/50 px-3.5 py-2.5">
                <span className="text-[12px] font-semibold">包含心率</span>
                <input
                  type="checkbox"
                  checked={hr}
                  disabled={!hasHr}
                  onChange={(e) => setHr(e.target.checked)}
                  className="size-4 accent-[var(--brand)]"
                />
              </label>
              <label className="flex items-center justify-between gap-3 rounded-xl bg-secondary/50 px-3.5 py-2.5">
                <span className="text-[12px] font-semibold">包含时间戳</span>
                <input
                  type="checkbox"
                  checked={time}
                  onChange={(e) => setTime(e.target.checked)}
                  className="size-4 accent-[var(--brand)]"
                />
              </label>
              <label className="flex items-center justify-between gap-3 rounded-xl bg-secondary/50 px-3.5 py-2.5">
                <span className="text-[12px] font-semibold">
                  模糊起终点
                  <span className="ml-1 text-[10px] font-normal text-muted-foreground">
                    各裁掉 200m
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={fuzz}
                  onChange={(e) => setFuzz(e.target.checked)}
                  className="size-4 accent-[var(--brand)]"
                />
              </label>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <Button variant="ghost" className="rounded-full" onClick={() => setOpen(false)}>
                取消
              </Button>
              <Button asChild className="rounded-full">
                <a href={href} download onClick={() => setTimeout(() => setOpen(false), 300)}>
                  下载 GPX
                </a>
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
