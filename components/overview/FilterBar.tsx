"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

const SPORTS = [
  { value: "all", label: "全部" },
  { value: "cycling", label: "骑行" },
  { value: "hiking", label: "徒步" },
  { value: "other", label: "越野" },
] as const;

interface Props {
  years: string[];
  year: string | null;
  sport: string;
}

export function FilterBar({ years, year, sport }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  function apply(next: { year?: string | null; sport?: string }) {
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    const nextYear = next.year === undefined ? year : next.year;
    const nextSport = next.sport ?? sport;

    if (nextYear) params.set("year", nextYear);
    else params.delete("year");
    if (nextSport && nextSport !== "all") params.set("sport", nextSport);
    else params.delete("sport");

    const qs = params.toString();
    startTransition(() => router.push(qs ? `/?${qs}` : "/", { scroll: false }));
  }

  return (
    <div
      className={cn(
        "mt-4 flex items-center justify-between gap-4 transition-opacity",
        "max-sm:flex-col max-sm:items-stretch max-sm:gap-2.5",
        pending && "opacity-60"
      )}
    >
      <ToggleGroup
        type="single"
        value={sport}
        aria-label="按运动类型筛选"
        onValueChange={(value: string) => value && apply({ sport: value })}
        className="gap-[3px] rounded-full border border-border/80 bg-card p-1 shadow-[var(--shadow-card)] max-sm:justify-between"
      >
        {SPORTS.map((item) => (
          <ToggleGroupItem
            key={item.value}
            value={item.value}
            className={cn(
              "h-auto rounded-full px-3.5 py-[7px] text-[12.5px] font-semibold text-muted-foreground",
              "hover:bg-secondary hover:text-foreground",
              "data-[state=on]:bg-[var(--brand-soft)] data-[state=on]:text-brand-ink",
              "max-sm:flex-1"
            )}
          >
            {item.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      <div className="flex flex-none items-center gap-2 rounded-full border border-border/80 bg-card py-1 pr-1.5 pl-3.5 whitespace-nowrap shadow-[var(--shadow-card)] max-sm:justify-between">
        <span className="shrink-0 text-[11.5px] font-semibold text-muted-foreground">年份</span>
        <Select
          value={year ?? "all"}
          onValueChange={(value) => apply({ year: value === "all" ? null : value })}
        >
          <SelectTrigger
            className="h-8 w-[128px] shrink-0 justify-between rounded-full border-0 bg-transparent px-2 text-[12.5px] font-semibold shadow-none focus-visible:ring-0"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end" className="rounded-2xl">
            <SelectItem value="all">全部年份</SelectItem>
            {years.map((y) => (
              <SelectItem key={y} value={y}>
                {y} 年
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
