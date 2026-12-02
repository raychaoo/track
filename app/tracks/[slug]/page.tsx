import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Comments } from "@/components/comments/Comments";
import { TrackMapPanel } from "@/components/tracks/TrackMapPanel";
import { ActivitySwitcher } from "@/components/tracks/ActivitySwitcher";
import { ProfileChart } from "@/components/tracks/ProfileChart";
import { SplitsTable } from "@/components/tracks/SplitsTable";
import { WeatherLine } from "@/components/tracks/WeatherLine";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getStore } from "@/lib/db";
import { hrZones } from "@/lib/data/insights";
import { computeSplits } from "@/lib/data/splits";
import {
  formatClock,
  formatDate,
  formatDuration,
  formatNumber,
  SPORT_LABEL,
} from "@/lib/format";

type Params = Promise<{ slug: string }>;

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const store = await getStore();
  const activity = await store.getBySlug(slug);
  if (!activity) return { title: "轨迹未找到" };
  return {
    title: activity.title,
    description: `${formatDate(activity.startedAt)} · ${formatNumber(activity.distanceKm, 1)} km · 爬升 ${formatNumber(activity.elevationGainM ?? 0, 0)} m`,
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
  const [activity, all] = await Promise.all([store.getBySlug(slug), store.listSummaries()]);
  if (!activity) notFound();

  const zones = hrZones([{ points: activity.route.points, durationSec: activity.durationSec }]);
  const zoneTotal = zones.reduce((s, z) => s + z.pct, 0) || 1;

  const tiles = [
    { label: "活动距离", value: activity.distanceKm.toFixed(2), unit: "km" },
    {
      label: "移动时间 / 总耗时",
      value: `${formatDuration(activity.durationSec)} / ${activity.elapsedSec ? formatClock(activity.elapsedSec) : "—"}`,
      unit: "",
    },
    {
      label: "平均 / 最快速度",
      value: `${formatNumber(activity.avgSpeedKmh ?? 0, 1)} / ${formatNumber(activity.maxSpeedKmh ?? 0, 1)}`,
      unit: "km/h",
    },
    {
      label: "平均 / 最大心率",
      value: `${activity.avgHr ?? "—"} / ${activity.maxHr ?? "—"}`,
      unit: "bpm",
    },
    { label: "累计爬升 (滤波降噪)", value: formatNumber(activity.elevationGainM ?? 0, 0), unit: "m" },
    { label: "最高海拔", value: formatNumber(activity.maxAltitudeM ?? 0, 0), unit: "m" },
  ];

  const options = all.slice(0, 60).map((a) => ({
    slug: a.slug,
    title: a.title,
    date: a.startedAt.slice(0, 10),
  }));

  return (
    <div className="pt-5 max-sm:pt-4">
      <Link
        href="/tracks"
        className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card px-3 py-1.5 text-[11.5px] font-semibold text-muted-foreground shadow-[var(--shadow-soft)] transition-colors hover:text-foreground"
      >
        ← 轨迹库
      </Link>

      <header className="mt-3.5 mb-[18px] flex items-start justify-between gap-6 max-lg:flex-col max-lg:gap-3">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <Badge
              variant="outline"
              className={`rounded-full text-[10.5px] font-semibold ${SPORT_BADGE[activity.sport] ?? ""}`}
            >
              {SPORT_LABEL[activity.sport]}
            </Badge>
            <span className="rounded-full bg-secondary/70 px-2.5 py-1 text-[10.5px] font-semibold tabular-nums text-muted-foreground">
              {activity.startedAt.slice(0, 10)}
            </span>
            <span className="rounded-full bg-secondary/70 px-2.5 py-1 text-[10.5px] font-semibold text-muted-foreground">
              {activity.source}
            </span>
          </div>
          <h1 className="mb-1.5 text-[34px] leading-[1.12] font-semibold tracking-[-0.035em] max-sm:text-[25px]">
            {activity.title}
          </h1>
          <p className="text-[12.5px] text-muted-foreground">{activity.location ?? "未标注地点"}</p>
          <WeatherLine weather={activity.weather} />
        </div>

        <div className="flex flex-none flex-wrap items-center justify-end gap-2 max-lg:w-full max-lg:justify-start">
          <ActivitySwitcher current={activity.slug} options={options} />
          <Button asChild variant="outline" className="rounded-full">
            <a href={`/api/tracks/${activity.slug}/gpx`} download>
              导出 GPX
            </a>
          </Button>
        </div>
      </header>

      <div className="grid grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] items-start gap-3.5 max-lg:grid-cols-1">
        <section
          aria-label="轨迹地图"
          className="relative aspect-[16/11] overflow-hidden rounded-[28px] border border-border/80 shadow-[var(--shadow-card)] max-lg:aspect-[16/10]"
        >
          <TrackMapPanel
            zoomControls
            route={{
              slug: activity.slug,
              sport: activity.sport,
              title: activity.title,
              points: activity.route.points,
            }}
          />
          <span className="absolute bottom-3 left-4 z-[500] rounded-full border border-border/70 bg-card/85 px-2.5 py-1 text-[10.5px] font-medium text-muted-foreground backdrop-blur">
            {activity.route.points.length} 个轨迹点 · GCJ-02 纠偏
          </span>
        </section>

        <aside className="rounded-[28px] border border-border/80 bg-card px-5 py-4 shadow-[var(--shadow-card)]">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em]">运动指标</h2>
          <p className="mb-3 text-[11px] text-muted-foreground">移动时间与总耗时分别统计</p>

          {activity.notes ? (
            <div className="mb-3 rounded-2xl bg-secondary/60 px-3.5 py-2.5">
              <div className="mb-0.5 text-[10px] font-semibold text-muted-foreground">活动备注</div>
              <p className="text-[11.5px] leading-relaxed text-foreground/75">{activity.notes}</p>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-2">
            {tiles.map((tile) => (
              <div key={tile.label} className="rounded-2xl bg-secondary/60 px-3 py-2.5">
                <div className="text-[10px] text-muted-foreground">{tile.label}</div>
                <div className="mt-0.5 flex items-baseline gap-1 text-[17px] font-semibold tracking-[-0.02em] tabular-nums">
                  {tile.value}
                  {tile.unit ? (
                    <i className="text-[9.5px] font-medium not-italic text-muted-foreground">
                      {tile.unit}
                    </i>
                  ) : null}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-3.5 border-t border-border/60 pt-3">
            <div className="mb-2 flex items-baseline justify-between">
              <span className="text-[12px] font-semibold">心率区间</span>
              <span className="text-[10px] text-muted-foreground">Karvonen 58–192</span>
            </div>
            <ul className="flex flex-col gap-[5px]">
              {zones.map((zone) => (
                <li
                  key={zone.code}
                  className="grid grid-cols-[34px_52px_minmax(0,1fr)_34px] items-center gap-2"
                >
                  <span className="text-[10px] text-muted-foreground">
                    {zone.code} {zone.name}
                  </span>
                  <span className="text-[9.5px] tabular-nums text-muted-foreground">{zone.range}</span>
                  <span className="h-[3px] overflow-hidden rounded-full bg-surface-3">
                    <span
                      className="block h-full rounded-full"
                      style={{
                        width: `${Math.max(1, (zone.pct / Math.max(1, ...zones.map((z) => z.pct))) * 100)}%`,
                        background: zone.color,
                      }}
                    />
                  </span>
                  <span className="text-right text-[10px] font-semibold tabular-nums">
                    {(zone.pct / zoneTotal * 100).toFixed(0)}%
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>

      <div className="mt-3.5">
        <ProfileChart
          points={activity.route.points}
          distanceKm={activity.distanceKm}
          maxAltitude={activity.maxAltitudeM}
          avgHr={activity.avgHr}
          avgSpeed={activity.avgSpeedKmh}
        />
      </div>

      <div className="mt-3.5 grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] items-start gap-3.5 max-lg:grid-cols-1">
        <section className="rounded-[28px] border border-border/80 bg-card px-[22px] py-4 shadow-[var(--shadow-card)]">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em]">分段明细</h2>
          <p className="mb-3 text-[11px] text-muted-foreground">按整公里切分，条形长度 = 该段速度</p>
          <SplitsTable splits={computeSplits(activity.route.points)} />
        </section>

        <section className="rounded-[28px] border border-border/80 bg-card px-[22px] py-4 shadow-[var(--shadow-card)]">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em]">路线对比</h2>
          <p className="mb-3 text-[11px] text-muted-foreground">同路线历史记录（起点 ≤600m、距离 ±15%）</p>
          <p className="rounded-2xl bg-secondary/60 px-4 py-6 text-center text-[11.5px] text-muted-foreground">
            同路线匹配与幽灵配速下一步接入
          </p>
        </section>
      </div>

      <Comments term={activity.slug} />
    </div>
  );
}
