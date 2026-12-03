"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SPORT_LABEL } from "@/lib/format";
import type { Sport } from "@/lib/types";

const ALL_OPTION = { value: "all", label: "全部" };

/** 顶栏里的全局筛选：年份 + 运动类型，改了就把参数带到当前页面 */
export function GlobalFilters({ years, sports }: { years: string[]; sports: Sport[] }) {
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  const year = searchParams?.get("year") ?? "all";
  const sport = searchParams?.get("sport") ?? "all";
  const sportOptions = [
    ALL_OPTION,
    ...sports.map((sport) => ({ value: sport, label: SPORT_LABEL[sport] })),
  ];

  function apply(next: { year?: string; sport?: string }) {
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    const nextYear = next.year ?? year;
    const nextSport = next.sport ?? sport;

    if (nextYear && nextYear !== "all") params.set("year", nextYear);
    else params.delete("year");
    if (nextSport && nextSport !== "all") params.set("sport", nextSport);
    else params.delete("sport");

    const qs = params.toString();
    startTransition(() => router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  }

  return (
    <div
      className={`flex items-center gap-2 transition-opacity max-sm:hidden ${
        pending ? "opacity-60" : ""
      }`}
    >
      <Select value={year} onValueChange={(value) => apply({ year: value })}>
        <SelectTrigger className="h-8 w-[150px] rounded-full border-border/70 bg-card text-[11.5px] font-semibold shadow-[var(--shadow-soft)]">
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

      <ToggleGroup
        type="single"
        value={sport}
        aria-label="按运动类型筛选"
        onValueChange={(value: string) => value && apply({ sport: value })}
        className="gap-0 rounded-full border border-border/70 bg-card p-0.5 shadow-[var(--shadow-soft)]"
      >
        {sportOptions.map((item) => (
          <ToggleGroupItem
            key={item.value}
            value={item.value}
            className="h-7 rounded-full px-2.5 text-[11px] font-semibold text-muted-foreground data-[state=on]:bg-[var(--brand-soft)] data-[state=on]:text-brand-ink"
          >
            {item.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}
