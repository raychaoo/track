"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Eye,
  EyeOff,
  FolderDown,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { OWNER_LABEL } from "@/lib/identity";

/**
 * 顶栏口令入口：访客看到一个「口令」胶囊，输入正确口令后变成主理人并解锁导入入口。
 *
 * 服务端每次渲染都会把 isAdmin() 的结果传进来，这里只负责交互与动效；
 * 权限判断始终在服务端（/import 页面与本组件无关地再验一次 cookie）。
 */
export function AdminGate({ admin }: { admin: boolean }) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [unlocked, setUnlocked] = useState(admin);
  const [open, setOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [token, setToken] = useState("");
  const [reveal, setReveal] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);
  const [flash, setFlash] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  // 服务端刷新后以 cookie 的判定为准（比如另一个标签页清了口令）
  useEffect(() => setUnlocked(admin), [admin]);

  useEffect(() => {
    if (!open && !menuOpen) return;
    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setMenuOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, menuOpen]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3400);
    return () => clearTimeout(id);
  }, [toast]);

  function reject(message: string) {
    setError(message);
    setShaking(true);
    setTimeout(() => setShaking(false), 420);
  }

  async function unlock(event: React.FormEvent) {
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
      setUnlocked(true);
      setOpen(false);
      setToken("");
      setReveal(false);
      setFlash((n) => n + 1);
      setToast(`${OWNER_LABEL}身份已解锁 · 导入 / 编辑 / GPX 导出已开放`);
      router.refresh();
    } catch {
      reject("网络错误，请重试");
    } finally {
      setPending(false);
    }
  }

  async function clearToken() {
    setMenuOpen(false);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      /* 网络失败也先回到访客视图，刷新后以服务端 cookie 为准 */
    }
    setUnlocked(false);
    setToast("口令已清除 · 已恢复访客视图");
    router.refresh();
  }

  return (
    <div ref={rootRef} className="relative flex flex-none items-center">
      {unlocked ? (
        <button
          type="button"
          onClick={() => setMenuOpen((value) => !value)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label={`${OWNER_LABEL}菜单`}
          className={cn(
            "group inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[11.5px] font-semibold transition-all",
            "border-[color-mix(in_srgb,var(--brand)_45%,transparent)] bg-[var(--brand-soft)] text-brand-ink",
            "hover:border-brand/70 hover:bg-[color-mix(in_srgb,var(--brand)_20%,transparent)]",
            "max-sm:px-2.5"
          )}
        >
          <span className="relative grid place-items-center">
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            <span
              key={flash}
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute inset-0 rounded-full bg-brand/30",
                flash > 0 && "animate-[gate-ping_1200ms_cubic-bezier(0.22,0.8,0.24,1)_1]"
              )}
            />
          </span>
          <span className="max-sm:hidden">{OWNER_LABEL}</span>
          <ChevronDown
            className={cn(
              "size-3 opacity-60 transition-transform max-sm:hidden",
              menuOpen && "rotate-180"
            )}
            aria-hidden="true"
          />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={cn(
            "group relative inline-flex h-8 items-center gap-1.5 overflow-hidden rounded-full border px-3 text-[11.5px] font-semibold transition-all",
            "border-border/80 bg-card text-muted-foreground shadow-[var(--shadow-soft)]",
            "hover:border-brand/45 hover:text-brand-ink",
            "max-sm:px-2.5"
          )}
        >
          <KeyRound
            className="size-3.5 transition-transform duration-300 group-hover:-rotate-12"
            aria-hidden="true"
          />
          <span className="max-sm:hidden">口令</span>
          {flash > 0 ? (
            <span
              key={flash}
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 -left-full w-full animate-[gate-sheen_900ms_ease-out_1] bg-gradient-to-r from-transparent via-white/50 to-transparent"
            />
          ) : null}
        </button>
      )}

      {open && !unlocked ? (
        <div
          role="dialog"
          aria-label={`输入${OWNER_LABEL}口令`}
          className={cn(
            "absolute top-[calc(100%+10px)] right-0 z-[70] w-[310px] rounded-2xl border border-border/80 bg-popover p-3.5",
            "shadow-[var(--shadow-float)] animate-[gate-pop_180ms_cubic-bezier(0.22,0.8,0.24,1)]",
            "max-sm:fixed max-sm:inset-x-2.5 max-sm:top-[64px] max-sm:w-auto"
          )}
        >
          <div className="mb-2.5 flex items-center gap-2.5">
            <span className="grid size-7 flex-none place-items-center rounded-[9px] bg-[var(--brand-soft)] text-brand-ink">
              <KeyRound className="size-3.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[12px] leading-tight font-semibold">{OWNER_LABEL}口令</p>
              <p className="mt-0.5 text-[10px] leading-tight text-muted-foreground">
                解锁后顶栏会出现「导入 GPX」
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="关闭口令输入"
              className="ml-auto grid size-6 flex-none place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          </div>

          <form onSubmit={unlock}>
            <div
              className={cn(
                "flex items-center gap-1.5 rounded-xl border bg-background/70 px-2.5 transition-[border-color,box-shadow]",
                "focus-within:border-brand/55 focus-within:ring-2 focus-within:ring-ring/25",
                error ? "border-destructive/55" : "border-border/80",
                shaking && "animate-[gate-shake_380ms_ease-in-out_1]"
              )}
            >
              <Lock className="size-3.5 flex-none text-muted-foreground" aria-hidden="true" />
              <input
                ref={inputRef}
                type={reveal ? "text" : "password"}
                value={token}
                onChange={(event) => {
                  setToken(event.target.value);
                  if (error) setError(null);
                }}
                placeholder="输入口令"
                autoComplete="current-password"
                aria-invalid={Boolean(error)}
                className="h-9 min-w-0 flex-1 bg-transparent text-[12.5px] tracking-wide outline-none placeholder:tracking-normal placeholder:text-muted-foreground/70"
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
              className={cn(
                "mt-2 text-[10.5px]",
                error ? "text-destructive" : "text-muted-foreground"
              )}
            >
              {error ?? "口令只写进 HttpOnly 签名 cookie，7 天后自动失效。"}
            </p>

            <button
              type="submit"
              disabled={pending || !token.trim()}
              className={cn(
                "mt-2.5 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-primary text-[12.5px] font-semibold text-primary-foreground",
                "shadow-[0_10px_24px_-14px_rgba(221,116,84,0.95)] transition-opacity hover:opacity-90",
                "disabled:cursor-not-allowed disabled:opacity-45"
              )}
            >
              {pending ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="size-3.5" aria-hidden="true" />
              )}
              {pending ? "验证中…" : `解锁${OWNER_LABEL}身份`}
            </button>
          </form>
        </div>
      ) : null}

      {menuOpen && unlocked ? (
        <div
          role="menu"
          aria-label={`${OWNER_LABEL}菜单`}
          className={cn(
            "absolute top-[calc(100%+10px)] right-0 z-[70] w-[228px] rounded-2xl border border-border/80 bg-popover p-1.5",
            "shadow-[var(--shadow-float)] animate-[gate-pop_160ms_cubic-bezier(0.22,0.8,0.24,1)]",
            "max-sm:fixed max-sm:inset-x-2.5 max-sm:top-[64px] max-sm:w-auto"
          )}
        >
          <div className="px-2.5 pt-1.5 pb-2">
            <p className="text-[10px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
              {OWNER_LABEL}权限
            </p>
            <p className="mt-1 text-[10px] leading-snug text-muted-foreground/85">
              导入、编辑、活动图片与 GPX 导出
            </p>
          </div>
          <Link
            href="/import"
            role="menuitem"
            onClick={() => setMenuOpen(false)}
            className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-[12px] font-semibold transition-colors hover:bg-secondary"
          >
            <Upload className="size-3.5 text-brand-ink" aria-hidden="true" />
            导入 GPX
          </Link>
          <Link
            href="/import#export"
            role="menuitem"
            onClick={() => setMenuOpen(false)}
            className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-[12px] font-semibold transition-colors hover:bg-secondary"
          >
            <FolderDown className="size-3.5 text-brand-ink" aria-hidden="true" />
            批量导出 GPX
          </Link>
          <div className="my-1 h-px bg-border/70" />
          <button
            type="button"
            role="menuitem"
            onClick={clearToken}
            className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[12px] font-semibold text-destructive transition-colors hover:bg-destructive/10"
          >
            <LogOut className="size-3.5" aria-hidden="true" />
            清除口令
          </button>
        </div>
      ) : null}

      {toast ? (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 bottom-6 z-[80] flex justify-center px-4"
        >
          <span className="animate-[gate-toast_240ms_cubic-bezier(0.22,0.8,0.24,1)] rounded-full border border-border/70 bg-card px-4 py-2 text-[11.5px] font-semibold shadow-[var(--shadow-float)]">
            {toast}
          </span>
        </div>
      ) : null}
    </div>
  );
}
