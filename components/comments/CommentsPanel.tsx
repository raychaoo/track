"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { MessageSquareOff } from "lucide-react";
import { Comments } from "@/components/comments/Comments";
import { Switch } from "@/components/ui/switch";

interface Props {
  /** giscus 的 discussion 映射键（就是 slug） */
  term: string;
  /** 这条活动自己的开关（activities.comments_enabled） */
  enabled: boolean;
  /** 全站总开关（settings 表） */
  globalEnabled: boolean;
  admin: boolean;
}

/**
 * 详情页评论区。
 *
 * 两层开关的合成规则：`globalEnabled && enabled` 才给访客看 giscus；
 * 任一关闭时访客拿到的页面里干脆没有这块（不留空卡片），
 * 主理人则始终能看到这一块，否则关掉之后就没有地方点回来了。
 */
export function CommentsPanel({ term, enabled, globalEnabled, admin }: Props) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = globalEnabled && enabled;

  async function toggle(next: boolean) {
    setPending(true);
    setError(null);
    try {
      const res = await fetch(`/api/tracks/${term}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commentsEnabled: next }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "切换失败");
        return;
      }
      // 详情页是 force-dynamic：refresh 会把新的 commentsEnabled 带回来
      router.refresh();
    } catch {
      setError("网络错误，请重试");
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      aria-label="评论"
      className="mt-3.5 rounded-3xl border border-border/80 bg-card px-[22px] py-5 shadow-[var(--shadow-card)]"
    >
      <div className="mb-4 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em]">评论</h2>
          <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">
            {!globalEnabled
              ? "全站评论已关闭 —— 访客看不到这一块"
              : !enabled
                ? "这条活动已关闭评论 —— 访客看不到这一块"
                : "用 GitHub 账号留言，按活动归档到 Discussions"}
            {admin && !globalEnabled ? (
              <>
                {" · "}
                <Link
                  href="/import#site-settings"
                  className="font-semibold text-brand-ink underline-offset-2 hover:underline"
                >
                  去站点设置打开
                </Link>
              </>
            ) : null}
          </p>
        </div>

        {admin ? (
          <label className="flex flex-none items-center gap-2 pt-0.5 text-[10.5px] font-medium text-muted-foreground">
            允许评论
            <Switch
              checked={enabled}
              onCheckedChange={toggle}
              disabled={pending}
              aria-label="这条活动是否允许评论"
            />
          </label>
        ) : null}
      </div>

      {error ? (
        <p className="mb-3 rounded-lg bg-destructive/10 px-3 py-2 text-[11px] text-destructive">
          {error}
        </p>
      ) : null}

      {open ? (
        <Comments term={term} />
      ) : (
        <div className="flex items-start gap-2.5 rounded-2xl bg-secondary/50 px-4 py-3.5">
          <MessageSquareOff
            className="mt-0.5 size-4 flex-none text-muted-foreground/70"
            strokeWidth={1.7}
            aria-hidden="true"
          />
          <div className="min-w-0 text-[11.5px] leading-relaxed text-muted-foreground">
            <p className="font-semibold text-foreground/75">
              {globalEnabled ? "这条活动的评论已关闭" : "全站评论已关闭"}
            </p>
            <p className="mt-0.5">
              {admin
                ? globalEnabled
                  ? "打开右上角的开关后，访客就能在下方留言。"
                  : "总开关在 /import 的站点设置里；单条开关只决定这条活动是否参与。"
                : "这是一条只读记录，评论区暂时不开放。"}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
