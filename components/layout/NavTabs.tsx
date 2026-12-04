"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { NAV_ITEMS } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { prefersReducedMotion } from "@/components/motion/gsap-env";

gsap.registerPlugin(useGSAP);

export function NavTabs({ admin = false }: { admin?: boolean }) {
  const pathname = usePathname() ?? "/";
  const navRef = useRef<HTMLElement>(null);
  /**
   * 悬停/聚焦时才发出「整页预取」：
   * 进页面就在视口里预取 4 个 tab 会白白多出 4 次服务端渲染（每个 0.7s+ 和一份 RSC 载荷），
   * 但用户把鼠标移上去基本就是要点了，这时预取几乎等于点击即到。
   */
  const [intent, setIntent] = useState<string | null>(null);
  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);
  // 导入入口只对主理人可见：口令在顶栏输入，解锁后刷新一次布局就会出现
  const items = NAV_ITEMS.filter((item) => item.href !== "/import" || admin);

  // 切页时给选中的 tab 一个极短的「回弹」：它回答的是「我现在在哪」，
  // 所以只在 pathname 变化时播，不随悬停乱动。
  useGSAP(
    () => {
      if (prefersReducedMotion()) return;
      const active = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
      if (!active) return;
      gsap.fromTo(
        active,
        { scale: 0.94 },
        { scale: 1, duration: 0.34, ease: "back.out(2.2)", clearProps: "transform" }
      );
    },
    { dependencies: [pathname], scope: navRef }
  );

  return (
    <nav
      ref={navRef}
      className="flex min-w-0 items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      aria-label="主导航"
    >
      {items.map((item) => {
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
              "max-sm:px-2 max-sm:py-1.5 max-sm:text-[12.5px]",
              active
                ? "bg-card text-foreground shadow-[0_1px_2px_rgba(23,19,15,0.06),0_6px_16px_-12px_rgba(23,19,15,0.45)]"
                : "text-muted-foreground hover:bg-secondary/70 hover:text-foreground"
            )}
          >
            {item.short ? (
              <>
                <span className="max-sm:hidden">{item.label}</span>
                <span className="hidden max-sm:inline">{item.short}</span>
              </>
            ) : (
              item.label
            )}
          </Link>
        );
      })}
    </nav>
  );
}
