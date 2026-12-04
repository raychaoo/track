"use client";

import Link from "next/link";
import { Suspense, useRef } from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import type { Sport } from "@/lib/types";
import { cn } from "@/lib/utils";
import { AdminGate } from "./AdminGate";
import { GlobalFilters } from "./GlobalFilters";
import { NavTabs } from "./NavTabs";
import { ThemeToggle } from "./ThemeToggle";
import { prefersReducedMotion } from "@/components/motion/gsap-env";

gsap.registerPlugin(useGSAP);

export function TopBar({
  years,
  sports,
  admin,
}: {
  years: string[];
  sports: Sport[];
  admin: boolean;
}) {
  const headerRef = useRef<HTMLElement>(null);

  // 顶栏是整站唯一的常驻元素：只在首次挂载时「落」下来一次，
  // 路由切换时 layout 不重挂，所以不会每次都动（避免干扰阅读）。
  useGSAP(
    () => {
      if (prefersReducedMotion()) return;
      gsap.from(headerRef.current, {
        y: -24,
        autoAlpha: 0,
        duration: 0.55,
        ease: "power3.out",
        clearProps: "transform,opacity,visibility",
      });
    },
    { scope: headerRef }
  );

  return (
    <header
      ref={headerRef}
      className={cn(
        "glass-panel sticky top-4 z-40 mx-auto mt-4 flex w-[min(calc(100%-40px),1440px)] items-center gap-3",
        "rounded-[20px] py-2 pr-3 pl-3.5",
        "max-sm:top-2.5 max-sm:mt-2.5 max-sm:w-[calc(100%-24px)] max-sm:gap-2 max-sm:py-2"
      )}
    >
      <Link href="/" className="flex flex-none items-center gap-2.5" aria-label="Track 首页">
        <span className="grid size-[30px] place-items-center rounded-[10px] bg-gradient-to-br from-[#ff8a57] via-[#fc4c02] to-[#d93a00] text-white shadow-[0_4px_12px_-4px_rgba(252,76,2,0.75)]">
          <svg viewBox="0 0 20 20" className="size-[19px]" fill="none" aria-hidden="true">
            <path
              d="M3 14.5 7 8l3.2 3.4L17 4.5"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="7" cy="8" r="1.6" fill="currentColor" />
          </svg>
        </span>
        <span className="text-[12.5px] font-bold tracking-[0.16em] max-sm:hidden">TRACK</span>
      </Link>

      <NavTabs admin={admin} />

      <div className="ml-auto flex flex-none items-center gap-2">
        <Suspense fallback={null}>
          <GlobalFilters years={years} sports={sports} />
        </Suspense>
        <AdminGate admin={admin} />
        <ThemeToggle />
      </div>
    </header>
  );
}
