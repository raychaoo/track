import type { Metadata } from "next";
import { ImportPanel } from "@/components/import/ImportPanel";
import { LoginForm } from "@/components/import/LoginForm";
import { isAdmin } from "@/lib/auth/guard";

export const metadata: Metadata = { title: "导入 GPX" };
export const dynamic = "force-dynamic";

export default async function ImportPage() {
  const admin = await isAdmin();

  return (
    <div className="pt-6 max-sm:pt-[18px]">
      <header className="mb-6">
        <span className="inline-flex items-center gap-[7px] rounded-full border border-border/80 bg-card py-1 pr-3 pl-2.5 text-[9.5px] font-semibold tracking-[0.14em] text-foreground/75 uppercase shadow-[var(--shadow-soft)]">
          <span className="size-1.5 rounded-full bg-brand" />
          {admin ? "Manual Import · Strava GPX" : "Read-only Visitor"}
        </span>
        <h1 className="mt-3.5 mb-2.5 text-[34px] leading-[1.12] font-semibold tracking-[-0.035em] max-sm:text-[26px]">
          {admin ? "导入 GPX 轨迹" : "导入需要站主身份"}
        </h1>
        <p className="max-w-[62ch] text-[13px] leading-relaxed text-muted-foreground">
          {admin
            ? "从 Strava 活动页导出 GPX，拖入即可解析轨迹、海拔、心率与速度，写入你的训练记录。"
            : "这个站点是公开只读的：所有活动由站主导入，访客只能查看。如果你有口令，可以在下面登录。"}
        </p>
      </header>

      {admin ? <ImportPanel /> : <LoginForm />}
    </div>
  );
}
