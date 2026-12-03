"use client";

import { PRIVACY_MAX_M, PRIVACY_STEP_M, normalizePrivacyMeters } from "@/lib/privacy";
import { cn } from "@/lib/utils";

export interface PrivacyValues {
  hideStartM: number;
  hideEndM: number;
}

interface Props {
  value: PrivacyValues;
  onChange: (next: PrivacyValues) => void;
  disabled?: boolean;
  className?: string;
}

const INPUT =
  "h-[34px] w-full rounded-[10px] border border-transparent bg-secondary/60 px-3 text-[12.5px] tabular-nums text-foreground outline-none transition-[background-color,box-shadow,border-color] placeholder:text-muted-foreground/70 focus:border-border/80 focus:bg-card focus:ring-2 focus:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-60";

/** 起 / 终点隐私裁剪的共用输入（导入页与详情页编辑都用它） */
export function PrivacyFields({ value, onChange, disabled, className }: Props) {
  const set = (key: keyof PrivacyValues, raw: string) => {
    const next = raw === "" ? 0 : Number(raw);
    onChange({ ...value, [key]: Number.isFinite(next) ? Math.max(0, next) : 0 });
  };

  const blur = (key: keyof PrivacyValues, raw: string) => {
    onChange({ ...value, [key]: normalizePrivacyMeters(raw) });
  };

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="grid grid-cols-2 gap-2.5">
        <PrivacyInput
          label="起点隐藏"
          value={value.hideStartM}
          disabled={disabled}
          onChange={(raw) => set("hideStartM", raw)}
          onBlur={(raw) => blur("hideStartM", raw)}
        />
        <PrivacyInput
          label="终点隐藏"
          value={value.hideEndM}
          disabled={disabled}
          onChange={(raw) => set("hideEndM", raw)}
          onBlur={(raw) => blur("hideEndM", raw)}
        />
      </div>
      <p className="text-[10px] leading-relaxed text-muted-foreground">
        0 = 不隐藏；按直线距离裁掉起 / 终点周围，最小 {PRIVACY_STEP_M}m，最多{" "}
        {PRIVACY_MAX_M / 1000}km，可同时开启。导出海报按原样绘制。
      </p>
    </div>
  );
}

function PrivacyInput({
  label,
  value,
  disabled,
  onChange,
  onBlur,
}: {
  label: string;
  value: number;
  disabled?: boolean;
  onChange: (raw: string) => void;
  onBlur: (raw: string) => void;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-[10px] font-medium text-muted-foreground">{label}</span>
      <span className="relative block">
        <input
          type="number"
          min={0}
          max={PRIVACY_MAX_M}
          step={PRIVACY_STEP_M}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          onBlur={(e) => onBlur(e.target.value)}
          className={cn(INPUT, "pr-9")}
        />
        <i className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[10px] font-medium not-italic text-muted-foreground">
          m
        </i>
      </span>
    </label>
  );
}
