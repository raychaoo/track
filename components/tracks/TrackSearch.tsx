"use client";

import { useEffect } from "react";

interface Props {
  value: string;
  onChange: (next: string) => void;
  region?: string;
  sport?: string;
}

/**
 * 侧栏搜索。
 *
 * 搜索是**纯客户端过滤**：站点只有几十条轨迹，整份列表本来就随 RSC 发给了浏览器，
 * 再为一个关键词打一次服务端（12–18ms CPU、独立的 cache key）毫无必要。
 *
 * 这里只负责两件事：
 * 1. 把输入交给 TrackExplorer，实时过滤列表和地图；
 * 2. 把关键词镜像回 URL（`?q=`），让筛选结果可分享 / 可刷新——用 history.replaceState
 *    而不是 router.replace，避免触发一次 RSC 请求。
 */
export function TrackSearch({ value, onChange, region, sport }: Props) {
  useEffect(() => {
    const timer = setTimeout(() => {
      const params = new URLSearchParams();
      if (region) params.set("region", region);
      if (sport && sport !== "all") params.set("sport", sport);
      if (value.trim()) params.set("q", value.trim());
      const qs = params.toString();
      const url = qs ? `/tracks?${qs}` : "/tracks";
      // 保留 Next 自己写进 history.state 的路由信息，否则前进 / 后退会丢状态
      window.history.replaceState(window.history.state, "", url);
    }, 300);
    return () => clearTimeout(timer);
  }, [value, region, sport]);

  return (
    <div className="relative mt-3">
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="搜索标题 / 地点 / 日期"
        aria-label="搜索轨迹"
        className="h-8 w-full rounded-full border border-border/70 bg-secondary/50 pr-7 pl-7 text-[11.5px] outline-none transition-shadow placeholder:text-muted-foreground focus:ring-2 focus:ring-ring/40"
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
          onClick={() => onChange("")}
          aria-label="清空搜索"
          className="absolute top-1.5 right-2 grid size-5 place-items-center rounded-full text-[11px] text-muted-foreground hover:text-foreground"
        >
          ✕
        </button>
      ) : null}
    </div>
  );
}
