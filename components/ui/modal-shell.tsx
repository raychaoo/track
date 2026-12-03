"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * 锁住页面滚动。
 *
 * 移动端只给 body 加 overflow:hidden 是不够的：iOS 上仍然能拖动背后的页面，
 * 弹窗里滑到尽头还会「滚动穿透」到背景。这里把 body 固定成 position:fixed
 * 并记住原来的滚动位置，关闭时再滚回去，等于彻底断掉背景滚动。
 */
export function useBodyScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const body = document.body;
    const scrollY = window.scrollY;
    const previous = {
      overflow: body.style.overflow,
      position: body.style.position,
      top: body.style.top,
      width: body.style.width,
      paddingRight: body.style.paddingRight,
    };
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;

    body.setAttribute("data-scroll-locked", "true");
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.width = "100%";
    // 桌面端滚动条消失会让内容横向跳一下，用等宽 padding 补回来
    if (scrollbarWidth > 0) body.style.paddingRight = `${scrollbarWidth}px`;

    return () => {
      body.removeAttribute("data-scroll-locked");
      body.style.overflow = previous.overflow;
      body.style.position = previous.position;
      body.style.top = previous.top;
      body.style.width = previous.width;
      body.style.paddingRight = previous.paddingRight;
      window.scrollTo(0, scrollY);
    };
  }, [active]);
}

interface ModalShellProps {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
  /** 面板（白色卡片）的额外样式 */
  panelClassName?: string;
  /** 遮罩层额外样式，比如想让背景更暗 / 更亮 */
  scrimClassName?: string;
  showClose?: boolean;
  /** 点遮罩是否关闭，默认 true */
  dismissOnScrim?: boolean;
}

/**
 * 统一的模态外壳：遮罩 + 滚动锁 + Esc 关闭 + 焦点归位。
 * 之前每个弹窗各写一份 fixed inset-0，移动端都漏了滚动锁，
 * 弹窗打开时背景还能滑——那正是这次要修的问题。
 */
export function ModalShell({
  open,
  onClose,
  label,
  children,
  panelClassName,
  scrimClassName,
  showClose = true,
  dismissOnScrim = true,
}: ModalShellProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  // onClose 通常是内联箭头函数，每次渲染都换身份；用 ref 存住，避免 effect 反复重跑
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const active = document.activeElement as HTMLElement | null;
    // 焦点移进弹窗，避免 Tab 还在背景页面里游走
    const id = requestAnimationFrame(() => panelRef.current?.focus());
    const FOCUSABLE =
      'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const panel = panelRef.current;
      if (!panel) return;
      const nodes = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (node) => node.offsetParent !== null
      );
      if (!nodes.length) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const focused = document.activeElement;
      // 简单的焦点环：Tab 到最后一项回到第一项，Shift+Tab 反向
      if (!event.shiftKey && focused === last) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && (focused === first || focused === panel)) {
        event.preventDefault();
        last.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(id);
      document.removeEventListener("keydown", onKeyDown);
      active?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className={cn(
        "fixed inset-0 z-[60] flex overflow-y-auto overscroll-contain bg-black/55 p-3 backdrop-blur-sm",
        "animate-[scrim-in_160ms_ease-out] sm:p-6",
        scrimClassName
      )}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={dismissOnScrim ? onClose : undefined}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        className={cn(
          "relative m-auto w-full outline-none",
          "animate-[sheet-in_220ms_cubic-bezier(0.22,0.8,0.24,1)]",
          panelClassName
        )}
      >
        {showClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="absolute top-3 right-3 z-10 grid size-8 place-items-center rounded-full border border-border/70 bg-card/90 text-muted-foreground shadow-[var(--shadow-soft)] backdrop-blur transition-colors hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        ) : null}
        {children}
      </div>
    </div>
  );
}
