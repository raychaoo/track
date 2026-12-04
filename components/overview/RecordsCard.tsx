import Link from "next/link";
import { SurfaceCard } from "@/components/ui/surface-card";
import type { RecordItem } from "@/lib/data/metrics";

export function RecordsCard({ records }: { records: RecordItem[] }) {
  return (
    <SurfaceCard title="个人纪录" desc="当前筛选条件下的极值" contentClassName="flex flex-col pt-3 pb-4">
      <ul className="flex flex-col">
        {records.map((r) => {
          // value 已经是格式化好的字符串（"128.2" / "185"），这里反解出数值与位数，
          // 让纪录卡也能滚动，而不是从 RecordItem 再把原始数字透传一路
          const raw = Number(r.value);
          const decimals = r.value.includes(".") ? 1 : 0;
          return (
          <li key={r.label}>
            <Link
              href={r.slug ? `/tracks/${r.slug}` : "#"}
              className="group flex items-center gap-3 border-b border-border/50 py-2.5 last:border-b-0"
            >
              <span
                className="size-1.5 flex-none rounded-full"
                style={{ background: r.color }}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">
                <span className="block text-[10.5px] font-semibold text-muted-foreground">
                  {r.label}
                </span>
                <span className="block truncate text-[11.5px] text-foreground/70 group-hover:text-foreground">
                  {r.title}
                </span>
              </span>
              <span className="flex flex-none items-baseline gap-1 text-[16px] font-semibold tracking-[-0.02em] tabular-nums">
                <span data-count data-value={raw} data-decimals={decimals}>
                  {r.value}
                </span>
                <i className="text-[10px] font-medium not-italic text-muted-foreground">
                  {r.unit}
                </i>
              </span>
            </Link>
          </li>
          );
        })}
      </ul>
    </SurfaceCard>
  );
}
