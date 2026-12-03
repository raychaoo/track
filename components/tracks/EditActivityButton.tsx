"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { OWNER_LABEL } from "@/lib/identity";

interface Props {
  slug: string;
  title: string;
  location: string | null;
  notes: string | null;
}

export function EditActivityButton({ slug, title, location, notes }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ title, location: location ?? "", notes: notes ?? "" });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setPending(true);
    setError(null);
    try {
      const res = await fetch(`/api/tracks/${slug}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "保存失败");
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError("网络错误，请重试");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button variant="outline" className="rounded-full" onClick={() => setOpen(true)}>
        <Pencil className="mr-1.5 size-3.5" />
        编辑
      </Button>

      {open ? (
        <div
          className="fixed inset-0 z-[60] grid place-items-center bg-black/35 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="编辑活动"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-[460px] rounded-3xl border border-border/80 bg-card p-5 shadow-[var(--shadow-float)]"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-[15px] font-semibold">编辑活动</h2>
            <p className="mt-1 mb-4 text-[11.5px] text-muted-foreground">
              只有{OWNER_LABEL}能改，改动会写回 D1。
            </p>

            <label className="mb-1 block text-[10.5px] font-semibold text-muted-foreground">
              标题
            </label>
            <input
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              className="mb-3 w-full rounded-xl border border-border/80 bg-background px-3 py-2 text-[12.5px] outline-none focus:ring-2 focus:ring-ring/40"
            />

            <label className="mb-1 block text-[10.5px] font-semibold text-muted-foreground">
              地点
            </label>
            <input
              value={form.location}
              onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
              className="mb-3 w-full rounded-xl border border-border/80 bg-background px-3 py-2 text-[12.5px] outline-none focus:ring-2 focus:ring-ring/40"
            />

            <label className="mb-1 block text-[10.5px] font-semibold text-muted-foreground">
              备注
            </label>
            <textarea
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              rows={3}
              className="mb-3 w-full resize-none rounded-xl border border-border/80 bg-background px-3 py-2 text-[12.5px] outline-none focus:ring-2 focus:ring-ring/40"
            />

            {error ? <p className="mb-2 text-[11.5px] text-destructive">{error}</p> : null}

            <div className="flex justify-end gap-2">
              <Button variant="ghost" className="rounded-full" onClick={() => setOpen(false)}>
                取消
              </Button>
              <Button className="rounded-full" onClick={save} disabled={pending}>
                {pending ? "保存中…" : "保存"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
