"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { MessageSquare, MessageSquareOff } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

/**
 * 全站评论总开关（站点设置，挂在 /import 底部）。
 *
 * 单条活动的开关在详情页底部的评论区里；这里只负责「一次性全关」。
 * 关闭后详情页仍会保留开关本身给主理人，只是访客看不到 giscus。
 */
export function CommentsGlobalToggle({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle(next: boolean) {
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/comments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: next }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "切换失败");
        return;
      }
      router.refresh();
    } catch {
      setError("网络错误，请重试");
    } finally {
      setPending(false);
    }
  }

  const Icon = enabled ? MessageSquare : MessageSquareOff;

  return (
    <section
      id="site-settings"
      aria-label="站点设置"
      className="scroll-mt-24 rounded-[24px] border border-border/80 bg-card px-[18px] py-4 shadow-[var(--shadow-card)]"
    >
      <div className="flex items-center gap-3.5 max-sm:items-start">
        <span
          className={cn(
            "grid size-9 flex-none place-items-center rounded-full",
            enabled ? "bg-[var(--brand-soft)] text-brand-ink" : "bg-secondary text-muted-foreground"
          )}
        >
          <Icon className="size-4" strokeWidth={1.8} aria-hidden="true" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="text-[13.5px] font-semibold tracking-[-0.01em]">评论功能</h2>
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[9.5px] font-semibold",
                enabled
                  ? "bg-hiking/15 text-hiking"
                  : "bg-secondary text-muted-foreground"
              )}
            >
              {enabled ? "全站开启" : "全站关闭"}
            </span>
          </div>
          <p className="mt-0.5 text-[10.5px] leading-relaxed text-muted-foreground">
            总开关：关闭后所有活动详情页都会隐藏评论区。单条活动仍可在详情页底部单独关闭。
          </p>
          {error ? <p className="mt-1 text-[10.5px] text-destructive">{error}</p> : null}
        </div>

        <div className="flex flex-none items-center gap-2 pt-1">
          <span className="text-[10.5px] text-muted-foreground">
            {pending ? "保存中…" : enabled ? "已开启" : "已关闭"}
          </span>
          <Switch
            checked={enabled}
            onCheckedChange={toggle}
            disabled={pending}
            aria-label="全站是否开启评论"
          />
        </div>
      </div>
    </section>
  );
}
