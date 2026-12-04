import Link from "next/link";
import { SurfaceCard } from "@/components/ui/surface-card";
import { GEAR } from "@/lib/config";
import { formatNumber, SPORT_LABEL } from "@/lib/format";
import type { ActivitySummary } from "@/lib/types";

export function GearBoard({ activities }: { activities: ActivitySummary[] }) {
  const kmBySport = new Map<string, number>();
  for (const a of activities) {
    kmBySport.set(a.sport, (kmBySport.get(a.sport) ?? 0) + a.distanceKm);
  }
  // 没有对应运动数据的分类不出现，避免展示 0 km 的空分类
  const gearItems = GEAR.filter((gear) => kmBySport.has(gear.sport));
  const gridCols =
    gearItems.length >= 3 ? "grid-cols-3" : gearItems.length === 2 ? "grid-cols-2" : "grid-cols-1";

  return (
    <SurfaceCard
      fill
      title="装备与维护"
      desc="按运动类型累加里程，接近保养阈值时提醒"
      action={
        <span className="text-[11.5px] font-semibold text-muted-foreground">管理装备 →</span>
      }
      contentClassName="pt-4 pb-4"
    >
      <div className={`grid gap-3 ${gridCols} max-lg:grid-cols-1`}>
        {gearItems.map((gear) => {
          const km = kmBySport.get(gear.sport) ?? 0;
          return (
            <div
              key={gear.id}
              className="rounded-2xl border border-border/60 bg-secondary/40 px-3.5 py-3"
            >
              <div className="flex items-center gap-1.5">
                <span
                  className="size-1.5 rounded-full"
                  style={{ background: `var(--${gear.sport})` }}
                  aria-hidden="true"
                />
                <span className="text-[10.5px] text-muted-foreground">
                  {SPORT_LABEL[gear.sport]}
                </span>
              </div>
              <div className="mt-0.5 truncate text-[12px] font-semibold">{gear.name}</div>
              <div className="mt-1.5 flex items-baseline gap-1 text-[20px] font-semibold tracking-[-0.02em] tabular-nums">
                <span data-count data-value={km} data-decimals={0}>
                  {formatNumber(km, 0)}
                </span>
                <i className="text-[9.5px] font-medium not-italic text-muted-foreground">
                  km 累计
                </i>
              </div>

              <ul className="mt-2.5 flex flex-col gap-2">
                {gear.parts.map((part) => {
                  const since = Math.round(km % part.intervalKm);
                  const remaining = part.intervalKm - since;
                  const pct = (since / part.intervalKm) * 100;
                  const urgent = remaining < part.intervalKm * 0.2;
                  return (
                    <li key={part.name}>
                      <div className="flex items-baseline justify-between text-[10px] text-muted-foreground">
                        <span>{part.name}</span>
                        <span className={urgent ? "font-semibold text-[var(--brand-ink)]" : ""}>
                          {remaining} km 后保养
                        </span>
                      </div>
                      <div className="mt-1 h-[3px] overflow-hidden rounded-full bg-surface-3">
                        <span
                          data-grow="x"
                          className="block h-full rounded-full"
                          style={{
                            width: `${Math.max(2, pct)}%`,
                            background: urgent ? "var(--brand)" : "var(--hiking)",
                          }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>

      <p className="mt-3 text-[10px] text-muted-foreground">
        阈值来自 <code className="font-mono">lib/config.ts</code> 的 GEAR 配置，
        <Link href="/import" className="underline decoration-dotted underline-offset-2">
          管理装备
        </Link>{" "}
        接入 D1 后会持久化。
      </p>
    </SurfaceCard>
  );
}
