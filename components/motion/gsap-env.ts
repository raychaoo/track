"use client";

import gsap from "gsap";
import { useGSAP } from "@gsap/react";

// 插件只在客户端组件里注册；gsap 本身在 SSR 阶段 import 是安全的（不触碰 window）
gsap.registerPlugin(useGSAP);

/** 系统设置了「减少动态效果」就整段跳过，不做 0 秒动画——0 秒也会闪一下 DOM */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** 全站动效统一的手感：短、轻微过冲、只动 transform / opacity */
export const MOTION = {
  ease: "power3.out",
  duration: 0.6,
  stagger: 0.06,
  y: 16,
} as const;

export { gsap, useGSAP };
