"use client";

import { useEffect, useRef, useState } from "react";
import { ImageDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadPoster, renderPoster, type PosterInput } from "@/lib/poster/render";

export function PosterDialog({ input, slug }: { input: PosterInput; slug: string }) {
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    setReady(false);
    let disposed = false;

    renderPoster(canvas, input)
      .then(() => {
        if (!disposed) setReady(true);
      })
      .catch(() => {
        if (!disposed) setReady(true);
      });

    return () => {
      disposed = true;
    };
  }, [open, input]);

  return (
    <>
      <Button variant="outline" className="rounded-full" onClick={() => setOpen(true)}>
        <ImageDown className="mr-1.5 size-3.5" />
        生成海报
      </Button>

      {open ? (
        <div
          className="fixed inset-0 z-[1000] grid place-items-center bg-black/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="分享海报"
          onClick={() => setOpen(false)}
        >
          <div
            className="flex max-h-[92vh] w-full max-w-[880px] flex-col gap-3 rounded-3xl border border-border/60 bg-card p-4 shadow-[var(--shadow-float)] sm:flex-row"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-2xl bg-secondary/50 p-3">
              <canvas
                ref={canvasRef}
                className="h-auto max-h-[76vh] w-auto max-w-full rounded-lg object-contain shadow-[0_18px_40px_-24px_rgba(0,0,0,0.6)]"
                style={{ aspectRatio: "9 / 16" }}
              />
            </div>

            <div className="flex w-full flex-col gap-3 sm:w-[220px] sm:justify-between">
              <div>
                <h2 className="text-[15px] font-semibold">分享海报</h2>
                <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
                  模板 A · 深色主视觉，1080×1920，前端 Canvas 实时合成。
                </p>
                <ul className="mt-3 flex flex-col gap-1.5 text-[11px] text-muted-foreground">
                  <li>· 路线按真实轨迹等比缩放</li>
                  <li>· 不含心率等隐私数据</li>
                  <li>· 可直接发朋友圈 / 小红书</li>
                </ul>
              </div>

              <div className="flex flex-col gap-2">
                <Button
                  className="rounded-full"
                  disabled={!ready}
                  onClick={() => {
                    if (canvasRef.current) {
                      downloadPoster(canvasRef.current, `track-${slug}.png`);
                    }
                  }}
                >
                  {ready ? "下载 PNG" : "生成中…"}
                </Button>
                <Button variant="ghost" className="rounded-full" onClick={() => setOpen(false)}>
                  关闭
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
