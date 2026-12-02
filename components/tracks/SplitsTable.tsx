import type { Split } from "@/lib/data/splits";
import { formatSplitTime } from "@/lib/data/splits";

export function SplitsTable({ splits, limit = 10 }: { splits: Split[]; limit?: number }) {
  if (!splits.length) return null;

  const maxSpeed = Math.max(1, ...splits.map((s) => s.speed));
  const shown = splits.slice(0, limit);

  return (
    <div>
      <div className="grid grid-cols-[52px_58px_minmax(0,1fr)_54px_54px] items-center gap-2 pb-1.5 text-[10px] font-semibold text-muted-foreground">
        <span>分段</span>
        <span>用时</span>
        <span>配速分布</span>
        <span className="text-right">爬升</span>
        <span className="text-right">心率</span>
      </div>
      <ul className="flex flex-col">
        {shown.map((split) => (
          <li
            key={split.index}
            className="grid grid-cols-[52px_58px_minmax(0,1fr)_54px_54px] items-center gap-2 border-t border-border/40 py-[5px] text-[11px] tabular-nums"
          >
            <span className="font-semibold">{split.label}</span>
            <span className="text-muted-foreground">{formatSplitTime(split.seconds)}</span>
            <span className="h-1.5 overflow-hidden rounded-full bg-surface-3">
              <span
                className="block h-full rounded-full bg-gradient-to-r from-cycling to-brand"
                style={{ width: `${Math.max(4, (split.speed / maxSpeed) * 100)}%` }}
                title={`${split.speed.toFixed(1)} km/h`}
              />
            </span>
            <span className="text-right text-muted-foreground">+{split.elevGain} m</span>
            <span className="text-right text-muted-foreground">{split.avgHr ?? "—"}</span>
          </li>
        ))}
      </ul>
      {splits.length > limit ? (
        <p className="mt-2 text-[10.5px] text-muted-foreground">
          共 {splits.length} 段，先显示前 {limit} 段
        </p>
      ) : null}
    </div>
  );
}
