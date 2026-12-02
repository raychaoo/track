"use client";

import { useRouter } from "next/navigation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface Option {
  slug: string;
  title: string;
  date: string;
}

export function ActivitySwitcher({ current, options }: { current: string; options: Option[] }) {
  const router = useRouter();

  return (
    <Select
      value={current}
      onValueChange={(slug) => router.push(`/tracks/${slug}`)}
    >
      <SelectTrigger className="h-9 w-[240px] rounded-full border-border/80 bg-card text-[12px] font-semibold shadow-[var(--shadow-soft)] max-sm:w-full">
        <SelectValue placeholder="切换活动" />
      </SelectTrigger>
      <SelectContent align="end" className="max-h-[320px] rounded-2xl">
        {options.map((option) => (
          <SelectItem key={option.slug} value={option.slug} className="text-[12.5px]">
            {option.date} · {option.title}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
