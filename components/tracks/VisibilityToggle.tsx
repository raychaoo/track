"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";

/** 站长专用：切换单条轨迹是否公开。隐藏后访客看不到，也不进入任何统计。 */
export function VisibilityToggle({ slug, visible }: { slug: string; visible: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    setPending(true);
    setError(null);
    try {
      const res = await fetch(`/api/tracks/${slug}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visible: !visible }),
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

  return (
    <div className="flex flex-col items-end gap-1 max-lg:items-start">
      <Button
        variant="outline"
        className="rounded-full"
        onClick={toggle}
        disabled={pending}
        title={visible ? "隐藏后访客看不到，也不计入统计" : "恢复后访客可以查看"}
      >
        {visible ? <EyeOff className="mr-1.5 size-3.5" /> : <Eye className="mr-1.5 size-3.5" />}
        {pending ? "保存中…" : visible ? "隐藏轨迹" : "恢复可见"}
      </Button>
      {error ? <span className="text-[10.5px] text-destructive">{error}</span> : null}
    </div>
  );
}
