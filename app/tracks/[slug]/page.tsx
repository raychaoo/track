import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Comments } from "@/components/comments/Comments";
import { TrackMap } from "@/components/map/TrackMap";
import { WeatherLine } from "@/components/tracks/WeatherLine";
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
          <WeatherLine weather={activity.weather} />
        </div>
        <div className="flex flex-none items-baseline gap-1.5 text-[44px] font-semibold tracking-[-0.04em] tabular-nums max-sm:text-[34px]">
          {formatNumber(activity.distanceKm, 1)}
          <span className="text-sm font-medium tracking-normal text-muted-foreground">km</span>
        </div>
      </header>

      <div className="grid grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] items-start gap-3.5 max-lg:grid-cols-1">
        <section
          aria-label="轨迹地图"
          className="relative aspect-[4/3] overflow-hidden rounded-[28px] border border-border/80 shadow-[var(--shadow-card)] max-lg:aspect-[16/10]"
        >
          <TrackMap
            routes={[
              {
                slug: activity.slug,
                sport: activity.sport,
                title: activity.title,
                points: activity.route.points,
              },
            ]}
            variant="single"
            zoomControls
          />
          <span className="absolute bottom-3 left-4 z-[500] rounded-full border border-border/70 bg-card/85 px-2.5 py-1 text-[10.5px] font-medium text-muted-foreground backdrop-blur">
            {activity.route.points.length} 个轨迹点 · 高德底图 · GCJ-02 纠偏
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

      <Comments term={activity.slug} />
    </div>
  );
}
