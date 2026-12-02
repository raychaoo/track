import { SurfaceCard } from "@/components/ui/surface-card";
import type { LoadWeek } from "@/lib/data/insights";

export function LoadChart({ weeks }: { weeks: LoadWeek[] }) {
  const max = Math.max(1, ...weeks.map((w) => w.load));
  const total = weeks.reduce((s, w) => s + w.load, 0);
  const avg = weeks.length ? total / weeks.length : 0;
  const peak = weeks.reduce((m, w) => (w.load > m.load ? w : m), weeks[0] ?? { key: "", label: "", load: 0 });

  return (
    <SurfaceCard
      title="训练负荷"
      desc="最近 12 周 TRIMP，虚线为周均值"
      action={
        <span className="rounded-full bg-secondary/70 px-2.5 py-1 text-[10.5px] font-semibold tabular-nums">
          峰值 {Math.round(peak.load)} · 周均 {Math.round(avg)}
        </span>
      }
      contentClassName="pt-4 pb-3"
    >
      <div className="relative flex h-[180px] items-stretch gap-1.5">
        <span
          className="pointer-events-none absolute inset-x-0 border-t border-dashed border-brand/40"
          style={{ bottom: `${(avg / max) * 100}%` }}
          aria-hidden="true"
        />
        {weeks.map((w) => (
          <div key={w.key} className="group flex flex-1 flex-col items-center gap-1.5">
            <div className="flex w-full flex-1 items-end">
              <div
                className="w-full rounded-t-md bg-gradient-to-b from-[#e08a66] to-cycling transition-all group-hover:from-[#e8a084]"
                style={{ height: `${Math.max(1.5, (w.load / max) * 100)}%` }}
                title={`${w.label} 当周 · TRIMP ${Math.round(w.load)}`}
              />
            </div>
            <span className="text-[9px] whitespace-nowrap text-muted-foreground">{w.label}</span>
          </div>
        ))}
      </div>
    </SurfaceCard>
  );
}
