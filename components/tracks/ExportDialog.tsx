"use client";

import Link from "next/link";
import { useState } from "react";
import { Download, FileArchive, FileCheck2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ModalShell } from "@/components/ui/modal-shell";
import { OWNER_LABEL } from "@/lib/identity";

interface Props {
  slug: string;
}

/**
 * 导出 GPX：只有主理人能看到这个入口（页面侧已经按 isAdmin 渲染），
 * 导出的是导入时留存的原文件——不抽稀、不剥离心率 / 时间，和当初拖进来的文件一致。
 */
export function ExportDialog({ slug }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button variant="outline" className="rounded-full" onClick={() => setOpen(true)}>
        <Download className="mr-1.5 size-3.5" />
        导出 GPX
      </Button>

      <ModalShell
        open={open}
        onClose={() => setOpen(false)}
        label="导出 GPX"
        panelClassName="max-w-[440px] rounded-3xl border border-border/80 bg-card p-5 shadow-[var(--shadow-float)]"
      >
        <div className="flex items-start gap-3 pr-8">
          <span className="grid size-10 flex-none place-items-center rounded-2xl bg-[var(--brand-soft)] text-brand-ink">
            <ShieldCheck className="size-5" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold tracking-[-0.01em]">导出 GPX</h2>
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
              仅{OWNER_LABEL}可导出，导出的就是导入时的原始文件。
            </p>
          </div>
        </div>

        <ul className="mt-4 flex flex-col gap-2">
          <li className="flex items-start gap-2 rounded-xl bg-secondary/50 px-3 py-2">
            <FileCheck2 className="mt-0.5 size-3.5 flex-none text-brand-ink" aria-hidden="true" />
            <span className="text-[11.5px] leading-relaxed text-foreground/80">
              原样返回：不抽稀轨迹、不剥离心率 / 时间戳，逐字节与导入文件一致。
            </span>
          </li>
          <li className="flex items-start gap-2 rounded-xl bg-secondary/50 px-3 py-2">
            <FileArchive className="mt-0.5 size-3.5 flex-none text-brand-ink" aria-hidden="true" />
            <span className="text-[11.5px] leading-relaxed text-foreground/80">
              历史导入如果没有留存原文件，会按库内轨迹重建一份，并在响应里标注。
            </span>
          </li>
        </ul>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <Button variant="ghost" className="rounded-full" onClick={() => setOpen(false)}>
            取消
          </Button>
          <Button asChild variant="outline" className="rounded-full">
            <Link href="/import#export" onClick={() => setOpen(false)}>
              批量导出
            </Link>
          </Button>
          <Button asChild className="rounded-full">
            <a
              href={`/api/tracks/${slug}/gpx`}
              download
              onClick={() => setTimeout(() => setOpen(false), 300)}
            >
              下载原样 GPX
            </a>
          </Button>
        </div>
      </ModalShell>
    </>
  );
}
