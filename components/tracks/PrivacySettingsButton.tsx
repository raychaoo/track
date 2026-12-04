"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { TrackMap } from "@/components/map/TrackMap";
import { useTrackPoints } from "@/components/tracks/TrackPointsProvider";
import { PrivacyFields, type PrivacyValues } from "@/components/privacy/PrivacyFields";
import { Button } from "@/components/ui/button";
import { maskRouteForVisitor } from "@/lib/privacy";
import type { Sport } from "@/lib/types";

interface Props {
  slug: string;
  hideStartM: number;
  hideEndM: number;
  sport: Sport;
  title: string;
}

/** 主理人专用：设置访客视角下起点 / 终点的隐藏距离 */
export function PrivacySettingsButton({
  slug,
  hideStartM,
  hideEndM,
  sport,
  title,
}: Props) {
  const router = useRouter();
  // 点集由详情页的 Provider 统一取一次，这里直接复用（缓存命中，不会多打一次请求）
  const { points } = useTrackPoints();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [values, setValues] = useState<PrivacyValues>({ hideStartM, hideEndM });

  const masked = useMemo(
    () => (points ? maskRouteForVisitor(points, values) : []),
    [points, values]
  );
  const changed = values.hideStartM !== hideStartM || values.hideEndM !== hideEndM;

  function openDialog() {
    setValues({ hideStartM, hideEndM });
    setError(null);
    setOpen(true);
  }

  async function save() {
    setPending(true);
    setError(null);
    try {
      const res = await fetch(`/api/tracks/${slug}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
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
      <Button
        variant="outline"
        className="rounded-full"
        onClick={openDialog}
        disabled={!points}
      >
        <ShieldCheck className="mr-1.5 size-3.5" />
        隐私
      </Button>

      {open ? (
        <div
          className="fixed inset-0 z-[60] grid place-items-center bg-black/35 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="隐私裁剪设置"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-[520px] rounded-3xl border border-border/80 bg-card p-5 shadow-[var(--shadow-float)]"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-[15px] font-semibold">隐私裁剪</h2>
            <p className="mt-1 mb-4 text-[11.5px] leading-relaxed text-muted-foreground">
              按直线距离裁掉访客看到的起点 / 终点范围。站长自己始终看到完整轨迹，导出海报也按原样绘制。
            </p>

            <PrivacyFields value={values} onChange={setValues} />

            <div className="relative mt-3 h-[170px] overflow-hidden rounded-xl border border-border/70 bg-surface-2">
              {masked.length >= 2 ? (
                <TrackMap
                  key={`${values.hideStartM}-${values.hideEndM}`}
                  routes={[
                    {
                      slug: "privacy-preview",
                      sport,
                      title,
                      points: masked,
                    },
                  ]}
                  variant="single"
                />
              ) : (
                <div className="grid h-full place-items-center px-6 text-center">
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    {!points
                      ? "正在加载轨迹点…"
                      : points.length < 2
                        ? "这条活动没有 GPS 轨迹。"
                        : "当前距离会把整条轨迹裁光，访客将看不到路线。"}
                  </p>
                </div>
              )}
              <span className="pointer-events-none absolute top-2.5 left-2.5 rounded-full border border-border/70 bg-card/90 px-2.5 py-1 text-[10px] font-semibold text-muted-foreground backdrop-blur">
                访客预览
              </span>
            </div>

            {error ? <p className="mt-3 text-[11.5px] text-destructive">{error}</p> : null}

            <div className="mt-4 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setValues({ hideStartM: 0, hideEndM: 0 })}
                className="text-[11px] font-semibold text-muted-foreground transition-colors hover:text-foreground"
              >
                全部不隐藏
              </button>
              <div className="flex gap-2">
                <Button variant="ghost" className="rounded-full" onClick={() => setOpen(false)}>
                  取消
                </Button>
                <Button className="rounded-full" onClick={save} disabled={pending || !changed}>
                  {pending ? "保存中…" : "保存"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
