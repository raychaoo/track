import { SPORT_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";

/** 地图左下 / 右上的运动类型图例：只画当前数据里出现过的分类 */
export function SportLegend({
  sports,
  className,
}: {
  sports: readonly string[];
  className?: string;
}) {
  if (!sports.length) return null;

  return (
    <div
      className={cn(
        "pointer-events-none flex gap-2 rounded-full border border-border/70 bg-card/85 px-3 py-1.5 text-[10.5px] font-semibold backdrop-blur",
        className
      )}
    >
      {sports.map((sport) => (
        <span key={sport} className="flex items-center gap-1.5">
          <i className="size-1.5 rounded-full" style={{ background: `var(--${sport})` }} />
          {SPORT_LABEL[sport] ?? sport}
        </span>
      ))}
    </div>
  );
}
