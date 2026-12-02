import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RoutePreview } from "@/components/tracks/RoutePreview";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { getStore } from "@/lib/db";
import {
  formatClock,
  formatDate,
  formatDuration,
  formatNumber,
  SPORT_LABEL,
} from "@/lib/format";
import { cn } from "@/lib/utils";

type Params = Promise<{ slug: string }>;

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const store = await getStore();
  const activity = await store.getBySlug(slug);
  if (!activity) return { title: "轨迹未找到" };
  return {
    title: activity.title,
    description: `${formatDate(activity.startedAt)} · ${formatNumber(
      activity.distanceKm,
      1
    )} km · 爬升 ${formatNumber(activity.elevationGainM ?? 0, 0)} m`,
  };
}

const SPORT_BADGE: Record<string, string> = {
  cycling: "text-cycling border-cycling/30",
  hiking: "text-hiking border-hiking/30",
  other: "text-other border-other/30",
};

export default async function TrackPage({ params }: { params: Params }) {
  const { slug } = await params;
  const store = await getStore();
  const activity = await store.getBySlug(slug);
  if (!activity) notFound();

  const stats = [
    { label: "移动时间", value: formatDuration(activity.durationSec) },
    { label: "总耗时", value: activity.elapsedSec ? formatClock(activity.elapsedSec) : "—" },
    { label: "累计爬升", value: formatNumber(activity.elevationGainM ?? 0, 0), unit: "m" },
    { label: "最高海拔", value: formatNumber(activity.maxAltitudeM ?? 0, 0), unit: "m" },
    { label: "平均速度", value: formatNumber(activity.avgSpeedKmh ?? 0, 1), unit: "km/h" },
    { label: "最高速度", value: formatNumber(activity.maxSpeedKmh ?? 0, 1), unit: "km/h" },
    { label: "平均心率", value: String(activity.avgHr ?? "—"), unit: "bpm" },
    { label: "最大心率", value: String(activity.maxHr ?? "—"), unit: "bpm" },
    { label: "消耗", value: activity.calories ? formatNumber(activity.calories, 0) : "—", unit: "kcal" },
  ];

  return (
    <div className="pt-5 max-sm:pt-4">
      <Link
        href="/tracks"
        className="mb-4 inline-block text-[12.5px] font-semibold text-muted-foreground transition-colors hover:text-brand-ink"
      >
        ← 全部轨迹
      </Link>

      <header className="mb-[18px] flex items-end justify-between gap-6 max-sm:flex-col max-sm:items-start max-sm:gap-2.5">
        <div>
          <Badge
            variant="outline"
            className={`mb-2 rounded-full text-[10.5px] font-semibold ${SPORT_BADGE[activity.sport] ?? ""}`}
          >
            {SPORT_LABEL[activity.sport]}
          </Badge>
          <h1 className="mb-1.5 text-[34px] leading-[1.12] font-semibold tracking-[-0.035em] max-sm:text-[25px]">
            {activity.title}
          </h1>
          <p className="text-[12.5px] text-muted-foreground">
            {formatDate(activity.startedAt)}
            {activity.location ? ` · ${activity.location}` : ""} · {activity.source}
          </p>
        </div>
        <div className="flex flex-none items-baseline gap-1.5 text-[44px] font-semibold tracking-[-0.04em] tabular-nums max-sm:text-[34px]">
          {formatNumber(activity.distanceKm, 1)}
          <span className="text-sm font-medium tracking-normal text-muted-foreground">km</span>
        </div>
      </header>

      <div className="grid grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] items-start gap-3.5 max-lg:grid-cols-1">
        <section
          aria-label="轨迹形状"
          className="relative aspect-[4/3] overflow-hidden rounded-[28px] border border-border/80 bg-[radial-gradient(120%_100%_at_50%_0%,var(--surface-2),var(--card)_72%)] shadow-[var(--shadow-card)] max-lg:aspect-[16/10]"
        >
          <div className="absolute inset-8">
            <RoutePreview path={activity.route.preview} sport={activity.sport} />
          </div>
          <span className="absolute bottom-4 left-5 text-[10.5px] text-muted-foreground">
            {activity.route.points.length} 个轨迹点 · 交互地图下一步接入
          </span>
        </section>

        <section
          aria-label="活动数据"
          className="rounded-[28px] border border-border/80 bg-card p-5 shadow-[var(--shadow-card)]"
        >
          <div className="grid grid-cols-2 gap-x-[18px] gap-y-2.5">
            {stats.map((s, i) => (
              <div
                key={s.label}
                className={cn(
                  "flex flex-col gap-1 py-2",
                  i < stats.length - 2 && "border-b border-border/50"
                )}
              >
                <span className="text-[10.5px] font-semibold text-muted-foreground">
                  {s.label}
                </span>
                <span className="flex items-baseline gap-1 text-[19px] font-semibold tracking-[-0.02em] tabular-nums">
                  {s.value}
                  {s.unit ? (
                    <i className="text-[10px] font-medium not-italic text-muted-foreground">
                      {s.unit}
                    </i>
                  ) : null}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {activity.notes ? (
        <section className="mt-3.5 rounded-3xl border border-border/80 bg-card px-[22px] py-[18px]">
          <h2 className="mb-1.5 text-[12.5px] font-semibold text-foreground/80">备注</h2>
          <Separator className="mb-2.5" />
          <p className="text-[12.5px] leading-[1.7] text-muted-foreground">{activity.notes}</p>
        </section>
      ) : null}
    </div>
  );
}
