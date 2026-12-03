"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { NAV_ITEMS } from "@/lib/nav";
import { cn } from "@/lib/utils";

export function NavTabs() {
  const pathname = usePathname() ?? "/";
  /**
   * 悬停/聚焦时才发出「整页预取」：
   * 进页面就在视口里预取 4 个 tab 会白白多出 4 次服务端渲染（每个 0.7s+ 和一份 RSC 载荷），
   * 但用户把鼠标移上去基本就是要点了，这时预取几乎等于点击即到。
   */
  const [intent, setIntent] = useState<string | null>(null);
  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <nav className="flex min-w-0 items-center gap-0.5" aria-label="主导航">
      {NAV_ITEMS.map((item) => {
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch={intent === item.href ? true : null}
            onMouseEnter={() => setIntent(item.href)}
            onFocus={() => setIntent(item.href)}
            onTouchStart={() => setIntent(item.href)}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-xl px-3.5 py-2 text-[13px] font-semibold whitespace-nowrap transition-colors",
              "max-sm:px-2.5 max-sm:py-1.5 max-sm:text-[12.5px]",
              active
                ? "bg-card text-foreground shadow-[0_1px_2px_rgba(35,33,29,0.07),0_6px_16px_-12px_rgba(35,33,29,0.4)]"
                : "text-muted-foreground hover:bg-secondary hover:text-foreground"
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
