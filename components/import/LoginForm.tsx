"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";

export function LoginForm() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "登录失败");
        return;
      }
      router.refresh();
    } catch {
      setError("网络错误，请重试");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="max-w-[420px]">
      <label className="mb-1.5 block text-[11.5px] font-semibold text-muted-foreground">
        站主口令
      </label>
      <input
        type="password"
        value={token}
        onChange={(e) => setToken(e.target.value)}
        placeholder="ADMIN_TOKEN"
        autoComplete="current-password"
        className="w-full rounded-full border border-border/80 bg-card px-4 py-2.5 text-[13px] outline-none transition-shadow focus:ring-2 focus:ring-ring/50"
      />
      {error ? <p className="mt-2 text-[11.5px] text-destructive">{error}</p> : null}
      <Button type="submit" disabled={pending || !token} className="mt-3 rounded-full">
        {pending ? "验证中…" : "登录"}
      </Button>
    </form>
  );
}
