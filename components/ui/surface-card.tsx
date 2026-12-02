import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface Props {
  title?: string;
  desc?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  /** 撑满父容器高度，用于同一行卡片等高 */
  fill?: boolean;
}

/** 页面里所有浅色卡片的统一外壳：圆角、描边、柔和投影都在这里 */
export function SurfaceCard({
  title,
  desc,
  action,
  children,
  className,
  contentClassName,
  fill = false,
}: Props) {
  return (
    <Card
      className={cn(
        "gap-0 rounded-3xl border-border/80 bg-card py-0 shadow-[var(--shadow-card)] max-sm:rounded-[20px]",
        fill && "flex h-full flex-col",
        className
      )}
    >
      {title ? (
        <CardHeader className="flex flex-wrap items-start justify-between gap-3.5 px-[22px] pt-5 pb-0 max-sm:px-4 max-sm:pt-4">
          <div className="min-w-0">
            <CardTitle className="text-[15px] font-semibold tracking-[-0.01em]">{title}</CardTitle>
            {desc ? (
              <CardDescription className="mt-1 text-[11.5px] leading-relaxed">
                {desc}
              </CardDescription>
            ) : null}
          </div>
          {action ? (
            <div className="flex-none max-sm:w-full max-sm:pt-0.5">{action}</div>
          ) : null}
        </CardHeader>
      ) : null}
      <CardContent className={cn("px-[22px] pt-4 pb-5 max-sm:px-4", fill && "flex flex-1 flex-col", contentClassName)}>
        {children}
      </CardContent>
    </Card>
  );
}
