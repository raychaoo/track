"use client";

import dynamic from "next/dynamic";
import type { GpxExportItem } from "@/components/import/GpxExportPanel";

/**
 * 主理人专属面板的懒加载入口。
 *
 * `/import` 对访客只渲染登录框，但 ImportPanel 会连带拉进 GPX 解析、derive、
 * 以及 868KB 城市边界数据（gzip 后也有 259KB）—— 访客为一个登录框多下 1MB JS。
 * 这里用 `ssr: false` 的 dynamic import 把两个面板拆成独立 chunk：
 * 只有真正登录后的管理员才会加载它们。
 */
const ImportPanel = dynamic(
  () => import("@/components/import/ImportPanel").then((mod) => mod.ImportPanel),
  {
    ssr: false,
    loading: () => <PanelSkeleton label="导入面板" />,
  }
);

const GpxExportPanel = dynamic(
  () => import("@/components/import/GpxExportPanel").then((mod) => mod.GpxExportPanel),
  {
    ssr: false,
    loading: () => <PanelSkeleton label="导出面板" />,
  }
);

function PanelSkeleton({ label }: { label: string }) {
  return (
    <div
      className="animate-pulse rounded-[28px] border border-border/80 bg-card px-6 py-9"
      aria-busy="true"
      aria-label={`${label}加载中`}
    >
      <div className="h-4 w-[180px] rounded-full bg-secondary" />
      <div className="mt-4 h-[160px] rounded-2xl bg-secondary/70" />
    </div>
  );
}

export function AdminImportSection({ exportItems }: { exportItems: GpxExportItem[] }) {
  return (
    <>
      <ImportPanel />
      <GpxExportPanel items={exportItems} />
    </>
  );
}
