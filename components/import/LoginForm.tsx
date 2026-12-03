"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Eye, EyeOff, KeyRound, Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { OWNER_LABEL } from "@/lib/identity";
import { cn } from "@/lib/utils";

/**
 * /import 的访客态：只给一个口令框，不泄露任何站点内部信息。
 * 顶栏也有同一个入口；这里留着是为了「点进 403 页面还能就地解锁」。
 */
export function LoginForm() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [reveal, setReveal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [shaking, setShaking] = useState(false);

  function reject(message: string) {
    setError(message);
    setShaking(true);
    setTimeout(() => setShaking(false), 420);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!token.trim() || pending) return;
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: token.trim() }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        reject(json.error ?? "口令不正确，请再试一次");
        return;
      }
      router.refresh();
    } catch {
      reject("网络错误，请重试");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="text-left">
      <label
        htmlFor="visitor-token"
        className="mb-1.5 flex items-center gap-1.5 text-[10.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase"
      >
        <KeyRound className="size-3" aria-hidden="true" />
        {OWNER_LABEL}口令
      </label>

      <div
        className={cn(
          "flex items-center gap-1.5 rounded-xl border bg-secondary/40 px-3 transition-[border-color,box-shadow]",
          "focus-within:border-brand/55 focus-within:bg-card focus-within:ring-2 focus-within:ring-ring/25",
          error ? "border-destructive/55" : "border-border/80",
          shaking && "animate-[gate-shake_380ms_ease-in-out_1]"
        )}
      >
        <Lock className="size-3.5 flex-none text-muted-foreground" aria-hidden="true" />
        <input
          id="visitor-token"
          type={reveal ? "text" : "password"}
          value={token}
          onChange={(event) => {
            setToken(event.target.value);
            if (error) setError(null);
          }}
          placeholder="输入口令解锁"
          autoComplete="current-password"
          aria-invalid={Boolean(error)}
          className="h-10 min-w-0 flex-1 bg-transparent text-[13px] tracking-wide outline-none placeholder:tracking-normal placeholder:text-muted-foreground/70"
        />
        <button
          type="button"
          onClick={() => setReveal((value) => !value)}
          aria-label={reveal ? "隐藏口令" : "显示口令"}
          className="grid size-6 flex-none place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
        >
          {reveal ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
        </button>
      </div>

      <p
        role={error ? "alert" : undefined}
        aria-live="polite"
        className={cn("mt-2 text-[10.5px]", error ? "text-destructive" : "text-muted-foreground")}
      >
        {error ?? "口令只写进 HttpOnly 签名 cookie，7 天后自动失效。"}
      </p>

      <Button
        type="submit"
        disabled={pending || !token.trim()}
        className="mt-3 h-10 w-full rounded-xl text-[12.5px] font-semibold"
      >
        {pending ? (
          <>
            <Loader2 className="size-3.5 animate-spin" /> 验证中…
          </>
        ) : (
          `解锁${OWNER_LABEL}身份`
        )}
      </Button>
    </form>
  );
}
