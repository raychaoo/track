"use client";

import { useRef, type ReactNode } from "react";
import { gsap, useGSAP, prefersReducedMotion, MOTION } from "./gsap-env";
import { cn } from "@/lib/utils";

interface MotionScopeProps {
  children: ReactNode;
  className?: string;
  /** 区块入场的目标；默认对直接子元素生效 */
  selector?: string;
  y?: number;
  stagger?: number;
  delay?: number;
  /** 只要内部的数据动画、不要区块入场时关掉 */
  reveal?: boolean;
}

/**
 * 全站动效作用域。放进页面/卡片外层即可，靠 data-* 声明让后代自己表态：
 *
 *   data-count + data-value + data-decimals   数值滚动（tabular-nums 保证不跳宽）
 *   data-grow="x" | "y"                        条形/柱形从 0 生长
 *   data-draw                                  SVG 路径/折线描绘
 *   data-pop                                   散点/圆点弹入
 *
 * 三条刻意的约束：
 * 1. 不做预置隐藏。元素进入视口前一直是可见的，JS 挂掉 / GSAP 没加载也不会内容消失。
 * 2. 用 IntersectionObserver 而不是 ScrollTrigger：只播一次，不值得多拉 40KB 插件。
 * 3. 动画只碰 transform / opacity / textContent，不改 width/height，避免逐帧布局。
 */
export function MotionScope({
  children,
  className,
  selector = ":scope > *",
  y = MOTION.y,
  stagger = MOTION.stagger,
  delay = 0,
  reveal = true,
}: MotionScopeProps) {
  const rootRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root || prefersReducedMotion()) return;

      const scopes = reveal ? Array.from(root.querySelectorAll<HTMLElement>(selector)) : [];
      const dataTargets = Array.from(
        root.querySelectorAll<HTMLElement>("[data-count],[data-grow],[data-draw],[data-pop]")
      ).filter((el) => el.closest("[data-motion-scope]") === root);

      if (!scopes.length && !dataTargets.length) return;

      const io = new IntersectionObserver(
        (entries) => {
          let queued = 0;
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            const el = entry.target as HTMLElement;
            io.unobserve(el);
            const index = queued++;
            if (el.hasAttribute("data-count")) {
              countUp(el);
            } else if (el.hasAttribute("data-grow")) {
              grow(el, index * 0.03);
            } else if (el.hasAttribute("data-draw")) {
              draw(el);
            } else if (el.hasAttribute("data-pop")) {
              pop(el, index * 0.012);
            } else if (reveal) {
              gsap.from(el, {
                y,
                autoAlpha: 0,
                duration: MOTION.duration,
                ease: MOTION.ease,
                delay: delay + index * stagger,
                overwrite: "auto",
                // 动画结束后擦掉内联 transform：残留的 translate(0,0) 会给 fixed 子孙
                // 造出新的包含块，地图浮层、sticky 元素会因此错位
                clearProps: "transform,opacity,visibility",
              });
            }
          });
        },
        { rootMargin: "0px 0px -6% 0px", threshold: 0.01 }
      );

      [...scopes, ...dataTargets].forEach((el) => io.observe(el));
      return () => io.disconnect();
    },
    { scope: rootRef }
  );

  return (
    <div ref={rootRef} data-motion-scope className={cn(className)}>
      {children}
    </div>
  );
}

function countUp(el: HTMLElement) {
  const target = Number(el.dataset.value ?? 0);
  const decimals = Math.min(2, Math.max(0, Number(el.dataset.decimals ?? 0)));
  if (!Number.isFinite(target) || target === 0) return;
  // 0 / 1 / 2 位小数都要支持：距离是两位（13.40 km），心率是整数
  const nf = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const proxy = { v: 0 };
  gsap.to(proxy, {
    v: target,
    duration: 1.3,
    // power2.out 会把 90% 的变化挤在开头 300ms，而那时区块还在淡入，
    // 观感上等于「数字直接出现」。用 inOut 把变化摊到整段，才看得见在滚。
    ease: "power1.inOut",
    delay: 0.15,
    onUpdate: () => {
      el.textContent = nf.format(proxy.v);
    },
    onComplete: () => {
      el.textContent = nf.format(target);
    },
  });
}

function grow(el: HTMLElement, delay: number) {
  const axis = el.dataset.grow === "y" ? "scaleY" : "scaleX";
  const origin = axis === "scaleY" ? "50% 100%" : "0% 50%";
  gsap.from(el, {
    [axis]: 0.001,
    transformOrigin: origin,
    duration: 0.7,
    ease: "power3.out",
    delay,
    clearProps: "transform,transformOrigin",
  });
}

function draw(el: HTMLElement) {
  const path = el as unknown as SVGPathElement;
  if (typeof path.getTotalLength !== "function") return;
  const length = path.getTotalLength();
  if (!length) return;
  gsap.set(path, { strokeDasharray: length, strokeDashoffset: length });
  gsap.to(path, {
    strokeDashoffset: 0,
    duration: 0.9,
    ease: "power2.inOut",
    clearProps: "strokeDasharray,strokeDashoffset",
  });
}

function pop(el: HTMLElement, delay: number) {
  // dense：给成百个小格子用的轻量版——只淡入、不缩放，逐列错开形成一次横扫
  if (el.dataset.pop === "dense") {
    const step = Number(el.dataset.popDelay ?? 0);
    gsap.from(el, {
      autoAlpha: 0.08,
      duration: 0.42,
      ease: "power1.out",
      delay: step,
      clearProps: "opacity,visibility",
    });
    return;
  }
  gsap.from(el, {
    scale: 0.2,
    autoAlpha: 0,
    transformOrigin: "50% 50%",
    duration: 0.45,
    ease: "back.out(2)",
    delay,
    clearProps: "transform,opacity,visibility",
  });
}
