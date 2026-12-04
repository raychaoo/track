import { SurfaceCard } from "@/components/ui/surface-card";
import { formatNumber } from "@/lib/format";

interface Props {
  cells: number;
  newKm: number;
  totalKm: number;
  repeatPct: number;
  monthly: { key: string; label: string; value: number }[];
}

export function ExploreCard({ cells, newKm, totalKm, repeatPct, monthly }: Props) {
  const max = Math.max(1, ...monthly.map((m) => m.value));

  return (
    <SurfaceCard
      fill
      title="探索网格"
      desc="100m 网格去重，区分刷街与新路线"
      contentClassName="pt-3 pb-3"
    >
      <div className="grid grid-cols-3 gap-2">
        {[
          { label: "已点亮网格", raw: cells, value: formatNumber(cells, 0), unit: "格" },
          { label: "新探索里程", raw: newKm, value: formatNumber(newKm, 0), unit: "km" },
          { label: "重复路线占比", raw: repeatPct, value: repeatPct.toFixed(0), unit: "%" },
        ].map((item) => (
          <div key={item.label} className="rounded-xl bg-secondary/50 px-2.5 py-2">
            <div className="text-[9.5px] text-muted-foreground">{item.label}</div>
            <div className="mt-0.5 flex items-baseline gap-0.5 text-[17px] font-semibold tabular-nums">
              <span data-count data-value={Math.round(item.raw)} data-decimals={0}>
                {item.value}
              </span>
              <i className="text-[9px] font-medium not-italic text-muted-foreground">
                {item.unit}
              </i>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3 flex h-[92px] items-stretch gap-[3px]">
        {monthly.map((m) => (
          <div key={m.key} className="group flex flex-1 flex-col items-center gap-1">
            <div className="flex w-full flex-1 items-end">
              <div
                data-grow="y"
                className="w-full rounded-t-[3px] bg-brand/85 transition-colors group-hover:bg-brand"
                style={{ height: `${Math.max(1.5, (m.value / max) * 100)}%` }}
                title={`${m.label} · 新增 ${m.value} 格`}
              />
            </div>
            <span className="text-[8.5px] whitespace-nowrap text-muted-foreground">{m.label}</span>
          </div>
        ))}
      </div>

      <div className="mt-2 border-t border-border/50 pt-2 text-[10px] text-muted-foreground">
        已跑 {formatNumber(totalKm, 0)} km，其中{" "}
        <span data-count data-value={newKm} data-decimals={0}>
          {formatNumber(newKm, 0)}
        </span>{" "}
        km 来自未走过的网格
      </div>
    </SurfaceCard>
  );
}
