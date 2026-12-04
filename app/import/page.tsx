import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FolderDown, Lock, ShieldAlert } from "lucide-react";
import { AdminImportSection } from "@/components/import/AdminImportSection";
import { CommentsGlobalToggle } from "@/components/comments/CommentsGlobalToggle";
import { LoginForm } from "@/components/import/LoginForm";
import { isAdmin } from "@/lib/auth/guard";
import { getCommentsEnabled } from "@/lib/comments/settings";
import { listSummariesCached } from "@/lib/db";
import { OWNER_LABEL } from "@/lib/identity";

export const metadata: Metadata = { title: "导入 GPX" };
export const dynamic = "force-dynamic";

export default async function ImportPage() {
  const admin = await isAdmin();

  if (!admin) {
    return (
      <div className="pt-6 max-sm:pt-[18px]">
        <section className="relative overflow-hidden rounded-[28px] border border-border/80 bg-card px-6 py-9 shadow-[var(--shadow-card)] max-sm:rounded-[22px] max-sm:px-4 max-sm:py-7">
          {/* 顶部一圈很淡的珊瑚光，给 403 页一点质感，但不喧宾夺主 */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-32 left-1/2 size-[460px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(252,76,2,0.16),transparent_68%)]"
          />

          <div className="relative mx-auto flex max-w-[440px] flex-col items-center text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-secondary/60 py-1 pr-3 pl-2 text-[9.5px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
              <ShieldAlert className="size-3" aria-hidden="true" />
              403 · 暂无权限
            </span>

            <span className="mt-5 grid size-16 place-items-center rounded-full bg-[var(--brand-soft)] text-brand-ink shadow-[0_0_0_10px_rgba(252,76,2,0.06)]">
              <Lock className="size-7" strokeWidth={1.7} aria-hidden="true" />
            </span>

            <h1 className="mt-4 text-[30px] leading-[1.15] font-semibold tracking-[-0.035em] max-sm:text-[25px]">
              暂无权限
            </h1>
            <p className="mt-2 text-[12.5px] leading-relaxed text-muted-foreground">
              这个站点是公开只读的。导入 GPX、编辑活动与导出 GPX 都只对{OWNER_LABEL}开放，
              访客只能浏览总览、分析与轨迹详情。
            </p>

            <div className="mt-6 w-full rounded-2xl border border-border/70 bg-secondary/25 p-4">
              <p className="mb-3 text-left text-[10.5px] leading-relaxed text-muted-foreground">
                在顶部 <span className="font-semibold text-foreground/75">「口令」</span>{" "}
                入口输入{OWNER_LABEL}口令即可解锁；也可以直接在下面输入。
              </p>
              <LoginForm />
            </div>

            <Link
              href="/"
              className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card px-3 py-1.5 text-[11.5px] font-semibold text-muted-foreground shadow-[var(--shadow-soft)] transition-colors hover:text-foreground"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              回到总览
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const [all, commentsEnabled] = await Promise.all([
    listSummariesCached(),
    getCommentsEnabled(),
  ]);
  const exportItems = all.map((activity) => ({
    slug: activity.slug,
    title: activity.title,
    sport: activity.sport,
    startedAt: activity.startedAt,
    distanceKm: activity.distanceKm,
  }));

  return (
    <div className="flex flex-col gap-4 pt-6 max-sm:pt-[18px]">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-[7px] rounded-full border border-border/80 bg-card py-1 pr-3 pl-2.5 text-[9.5px] font-semibold tracking-[0.14em] text-foreground/75 uppercase shadow-[var(--shadow-soft)]">
            <span className="size-1.5 rounded-full bg-brand" />
            Manual Import · Strava GPX
          </span>
          <h1 className="mt-3 text-[32px] leading-[1.14] font-semibold tracking-[-0.035em] max-sm:text-[25px]">
            导入 GPX 轨迹
          </h1>
          <p className="mt-1.5 max-w-[62ch] text-[12.5px] leading-relaxed text-muted-foreground">
            从 Strava 活动页导出 GPX，拖入即可解析轨迹、海拔、心率与速度并写入记录；
            原始文件同时留档，之后可以原样导出。
          </p>
        </div>

        <a
          href="#export"
          className="inline-flex flex-none items-center gap-1.5 rounded-full border border-border/80 bg-card px-3.5 py-2 text-[11.5px] font-semibold text-muted-foreground shadow-[var(--shadow-soft)] transition-colors hover:text-brand-ink"
        >
          <FolderDown className="size-3.5" aria-hidden="true" />
          批量导出 GPX
        </a>
      </header>

      <AdminImportSection exportItems={exportItems} />
      <CommentsGlobalToggle enabled={commentsEnabled} />
    </div>
  );
}
