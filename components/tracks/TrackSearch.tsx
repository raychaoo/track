"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

interface Props {
  initial: string;
  region?: string;
  sport?: string;
}

/** 侧栏搜索：300ms 防抖后把 q 写进 URL，让服务端同时过滤列表和地图 */
export function TrackSearch({ initial, region, sport }: Props) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (value === initial) return;
    const timer = setTimeout(() => {
      const params = new URLSearchParams();
      if (region) params.set("region", region);
      if (sport && sport !== "all") params.set("sport", sport);
      if (value.trim()) params.set("q", value.trim());
      const qs = params.toString();
      startTransition(() => router.replace(qs ? `/tracks?${qs}` : "/tracks", { scroll: false }));
    }, 300);
    return () => clearTimeout(timer);
  }, [value, initial, region, sport, router]);

  return (
    <div className="relative mt-3">
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="搜索标题 / 地点 / 日期"
        aria-label="搜索轨迹"
        className={`h-8 w-full rounded-full border border-border/70 bg-secondary/50 pr-7 pl-7 text-[11.5px] outline-none transition-shadow placeholder:text-muted-foreground focus:ring-2 focus:ring-ring/40 ${
          pending ? "opacity-60" : ""
        }`}
      />
      <svg
        viewBox="0 0 16 16"
        className="pointer-events-none absolute top-2 left-2.5 size-3 text-muted-foreground"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="7" cy="7" r="4.2" stroke="currentColor" strokeWidth="1.4" />
        <path d="m10.2 10.2 3 3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
      {value ? (
        <button
          type="button"
          onClick={() => setValue("")}
          aria-label="清空搜索"
          className="absolute top-1.5 right-2 grid size-5 place-items-center rounded-full text-[11px] text-muted-foreground hover:text-foreground"
        >
          ✕
        </button>
      ) : null}
    </div>
  );
}
