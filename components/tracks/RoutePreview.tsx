import type { Sport } from "@/lib/types";
import { cn } from "@/lib/utils";

const COLOR: Record<Sport, string> = {
  cycling: "text-cycling",
  hiking: "text-hiking",
  other: "text-other",
};

interface Props {
  path: string;
  sport: Sport;
  className?: string;
}

/**
 * 归一化折线（1024×1024 画布）画的路线缩略图，纯 SVG，不依赖瓦片。
 */
export function RoutePreview({ path, sport, className }: Props) {
  if (!path) {
    return (
      <div
        className={cn(
          "h-full w-full rounded-[inherit] bg-[repeating-linear-gradient(45deg,var(--surface-2),var(--surface-2)_8px,var(--surface-3)_8px,var(--surface-3)_16px)]",
          className
        )}
      />
    );
  }

  return (
    <svg
      viewBox="0 0 1024 1024"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      className={cn("block h-full w-full overflow-visible", COLOR[sport], className)}
    >
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.16"
        strokeWidth="18"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
