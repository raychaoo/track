"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * 最小的开关原语（shadcn 没装 switch，为两个评论开关单独拉一个包不划算）。
 *
 * 用 button + role="switch"：键盘可聚焦、可空格切换，读屏能念出开 / 关，
 * 样式沿用站点的 --brand token（开）与 secondary（关）。
 */
export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
  className?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
}

export function Switch({
  checked,
  onCheckedChange,
  disabled,
  id,
  className,
  ...props
}: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      id={id}
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "relative inline-flex h-[22px] w-[38px] flex-none items-center rounded-full border transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-2",
        "disabled:cursor-not-allowed disabled:opacity-55",
        checked ? "border-brand bg-brand" : "border-border/80 bg-surface-3",
        className
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn(
          "ml-[2px] block size-[16px] rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.22)] transition-transform",
          checked && "translate-x-[16px]"
        )}
      />
    </button>
  );
}
