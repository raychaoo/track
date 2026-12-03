"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ActivityPhotos } from "@/components/tracks/ActivityPhotos";
import { ActivitySwitcher } from "@/components/tracks/ActivitySwitcher";
import { EditActivityButton } from "@/components/tracks/EditActivityButton";
import { ExportDialog } from "@/components/tracks/ExportDialog";
import { PosterDialog } from "@/components/tracks/PosterDialog";
import { PrivacySettingsButton } from "@/components/tracks/PrivacySettingsButton";
import { ProfileChart } from "@/components/tracks/ProfileChart";
import { SplitsPanel } from "@/components/tracks/SplitsPanel";
import { TrackMapPanel } from "@/components/tracks/TrackMapPanel";
import { VisibilityToggle } from "@/components/tracks/VisibilityToggle";
import { WeatherLine } from "@/components/tracks/WeatherLine";
import { Comments } from "@/components/comments/Comments";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { hrZones } from "@/lib/data/insights";
import { compareAtKm, type SameRouteMatch } from "@/lib/data/sameRoute";
import { computeSplits, formatSplitTime } from "@/lib/data/splits";
import { isPlaceholderLocation } from "@/lib/geo/place";
import {
  formatClock,
  formatDateTime,
  formatDuration,
  formatNumber,
  formatTime,
  SPORT_LABEL,
} from "@/lib/format";
import { isRouteVisible, maskRouteForVisitor } from "@/lib/privacy";
import type { RouteHead } from "@/lib/db/store";
import type { Activity, ActivitySummary } from "@/lib/types";
import { cn } from "@/lib/utils";

const SPORT_BADGE: Record<string, string> = {
  cycling: "text-cycling border-cycling/30",
  hiking: "text-hiking border-hiking/30",
  other: "text-other border-other/30",
};

interface Props {
  activity: Activity;
  ghostActivity: Activity | null;
  groupHeads: RouteHead[];
  all: ActivitySummary[];
  admin: boolean;
}

/**
 * 详情页的所有展示逻辑都在客户端：
 * - 隐藏轨迹对访客返回「不可见」提示（站长仍能查看）；
 * - 地图 / 剖面 / 回放使用按该活动配置裁掉起 / 终点的点集；
 * - 同路线对比与活动切换列表同样过滤掉隐藏项。
 * 距离、海拔等统计数字保持完整口径（按需求不做改动）。
 */
export function TrackDetailView({ activity, ghostActivity, groupHeads, all, admin }: Props) {
  const view = useMemo(() => {
    const region = activity.region ?? null;
    const displayLocation = isPlaceholderLocation(activity.location)
      ? (region?.label ?? null)
      : activity.location!.trim();

    const matches: SameRouteMatch[] = groupHeads
      .filter((head) => head.slug !== activity.slug && isRouteVisible(head.visible, admin))
      .map((head) => ({
        slug: head.slug,
        title: head.title,
        date: head.startedAt.slice(0, 10),
        distanceKm: head.distanceKm,
        durationSec: head.durationSec,
        avgSpeed: head.durationSec > 0 ? (head.distanceKm / head.durationSec) * 3600 : 0,
        avgHr: head.avgHr,
      }));

    // 手动拼 ?ghost=<隐藏轨迹> 也不应该让访客看到隐藏轨迹
    const ghost =
      ghostActivity && isRouteVisible(ghostActivity.visible, admin)
        ? {
            slug: ghostActivity.slug,
            title: ghostActivity.title,
            sport: ghostActivity.sport,
            startedAt: ghostActivity.startedAt,
            distanceKm: ghostActivity.distanceKm,
            points: admin
              ? ghostActivity.route.points
              : maskRouteForVisitor(ghostActivity.route.points, ghostActivity),
          }
        : null;

    const fullPoints = activity.route.points;
    const routePoints = admin ? fullPoints : maskRouteForVisitor(fullPoints, activity);
    const mapHidden = fullPoints.length >= 2 && routePoints.length < 2;

    const compare = ghost ? compareAtKm(fullPoints, ghostActivity!.route.points, 5) : [];

    const zones = hrZones([{ points: fullPoints, durationSec: activity.durationSec }]);
    const zoneTotal = zones.reduce((s, z) => s + z.pct, 0) || 1;
    const splitsByStep = {
      1: computeSplits(fullPoints, 1),
      5: computeSplits(fullPoints, 5),
      10: computeSplits(fullPoints, 10),
    };
    const hasSplits = splitsByStep[1].length > 0;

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
      {
        label: "累计爬升 (滤波降噪)",
        value: formatNumber(activity.elevationGainM ?? 0, 0),
        unit: "m",
      },
      { label: "最高海拔", value: formatNumber(activity.maxAltitudeM ?? 0, 0), unit: "m" },
    ];

    const environment: { label: string; value: string }[] = [];
    if (activity.avgTempC !== null && activity.avgTempC !== undefined) {
      environment.push({
        label: "温度（均 / 最低–最高）",
        value: `${formatNumber(activity.avgTempC, 1)}°C · ${formatNumber(activity.minTempC ?? activity.avgTempC, 1)}–${formatNumber(activity.maxTempC ?? activity.avgTempC, 1)}°C`,
      });
    }
    if (activity.descentM !== null && activity.descentM !== undefined) {
      environment.push({ label: "累计下降", value: `${formatNumber(activity.descentM, 0)} m` });
    }
    if (activity.avgCadence !== null && activity.avgCadence !== undefined) {
      environment.push({
        label: "踏频（均 / 最大）",
        value: `${Math.round(activity.avgCadence)} / ${activity.maxCadence ?? "—"} rpm`,
      });
    }
    if (activity.avgPower !== null && activity.avgPower !== undefined) {
      environment.push({
        label: "功率（均 / 最大）",
        value: `${Math.round(activity.avgPower)} / ${activity.maxPower ?? "—"} W`,
      });
    }
    if (activity.gpxCreator) {
      environment.push({ label: "GPX 来源", value: activity.gpxCreator });
    }
    // 这条活动是 GPX 兜底导入的：极速由轨迹窗口推算，不是 Strava 的平滑流值
    if (activity.source?.includes("GPX")) {
      environment.push({ label: "指标口径", value: "极速为轨迹推算（±3 点窗口）" });
    }

    const options = all
      .filter((a) => isRouteVisible(a.visible, admin))
      .slice(0, 60)
      .map((a) => ({
        slug: a.slug,
        title: a.title,
        date: a.startedAt.slice(0, 10),
      }));

    return {
      displayLocation,
      matches,
      ghost,
      routePoints,
      mapHidden,
      compare,
      zones,
      zoneTotal,
      splitsByStep,
      hasSplits,
      tiles,
      environment,
      options,
    };
  }, [activity, ghostActivity, groupHeads, all, admin]);

  if (!isRouteVisible(activity.visible, admin)) {
    return (
      <div className="grid min-h-[60vh] place-items-center pt-10">
        <div className="max-w-[420px] rounded-3xl border border-border/80 bg-card px-8 py-10 text-center shadow-[var(--shadow-card)]">
          <p className="text-[15px] font-semibold">这条轨迹已被设为私密</p>
          <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">
            站长隐藏了这次活动，它不会出现在列表、地图或任何统计里。
          </p>
          <Button asChild className="mt-5 rounded-full">
            <Link href="/tracks">返回轨迹库</Link>
          </Button>
        </div>
      </div>
    );
  }

  const { ghost } = view;
  const maskedGhost =
    ghost && ghost.points.length >= 2
      ? {
          route: {
            slug: ghost.slug,
            sport: ghost.sport,
            title: ghost.title,
            points: ghost.points,
          },
          label: `${ghost.startedAt.slice(5, 10)} ${ghost.title}`,
        }
      : null;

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
            {!activity.visible ? (
              <span className="rounded-full bg-destructive/10 px-2.5 py-1 text-[10.5px] font-semibold text-destructive">
                已隐藏 · 访客不可见
              </span>
            ) : null}
            {admin && (activity.hideStartM > 0 || activity.hideEndM > 0) ? (
              <span className="rounded-full bg-secondary/70 px-2.5 py-1 text-[10.5px] font-semibold text-muted-foreground">
                访客裁剪
                {activity.hideStartM > 0 ? ` · 起点 ${activity.hideStartM}m` : ""}
                {activity.hideEndM > 0 ? ` · 终点 ${activity.hideEndM}m` : ""}
              </span>
            ) : null}
          </div>
          <h1 className="mb-1.5 text-[34px] leading-[1.12] font-semibold tracking-[-0.035em] max-sm:text-[25px]">
            {activity.title}
          </h1>
          <p className="text-[12.5px] text-muted-foreground">
            {view.displayLocation ?? "未标注地点"}
          </p>
          <p className="mt-0.5 text-[10.5px] tabular-nums text-muted-foreground/85">
            {formatDateTime(activity.startedAt)}
            {activity.endedAt ? ` → ${formatTime(activity.endedAt)}` : ""}
            {" · 总耗时 "}
            {formatDuration(activity.elapsedSec ?? activity.durationSec)}
          </p>
          <WeatherLine weather={activity.weather} />
        </div>

        <div className="flex flex-none flex-wrap items-center justify-end gap-2 max-lg:w-full max-lg:justify-start">
          <ActivitySwitcher current={activity.slug} options={view.options} />
          {admin ? (
            <>
              <EditActivityButton
                slug={activity.slug}
                title={activity.title}
                location={view.displayLocation}
                notes={activity.notes}
              />
              <VisibilityToggle slug={activity.slug} visible={activity.visible} />
              <PrivacySettingsButton
                slug={activity.slug}
                hideStartM={activity.hideStartM}
                hideEndM={activity.hideEndM}
                points={activity.route.points}
                sport={activity.sport}
                title={activity.title}
              />
            </>
          ) : null}
          <ExportDialog slug={activity.slug} hasHr={(activity.maxHr ?? 0) > 0} />
          <PosterDialog
            slug={activity.slug}
            input={{
              title: activity.title,
              sportLabel: SPORT_LABEL[activity.sport],
              date: activity.startedAt.slice(0, 10),
              location: view.displayLocation,
              distanceKm: activity.distanceKm,
              durationLabel: formatDuration(activity.durationSec),
              elevationM: activity.elevationGainM ?? 0,
              avgSpeedKmh: activity.avgSpeedKmh ?? 0,
              // 海报按需求不做隐私裁剪，直接用完整轮廓
              routePath: activity.route.preview,
            }}
          />
          {view.matches.length ? (
            <Button asChild className="rounded-full">
              <a
                href={
                  ghost
                    ? `/tracks/${activity.slug}#compare`
                    : `/tracks/${activity.slug}?ghost=${view.matches[0].slug}#compare`
                }
              >
                轨迹对比
              </a>
            </Button>
          ) : null}
        </div>
      </header>

      <div className="grid grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] items-stretch gap-3.5 max-lg:grid-cols-1">
        <section
          aria-label="轨迹地图"
          className="relative h-full min-h-[420px] overflow-hidden rounded-[28px] border border-border/80 shadow-[var(--shadow-card)] max-lg:min-h-[320px]"
        >
          {view.mapHidden ? (
            <PrivacyRouteNotice />
          ) : (
            <TrackMapPanel
              zoomControls
              route={{
                slug: activity.slug,
                sport: activity.sport,
                title: activity.title,
                points: view.routePoints,
              }}
              ghost={maskedGhost}
            />
          )}
        </section>

        <aside className="flex h-full flex-col rounded-[28px] border border-border/80 bg-card px-5 py-4 shadow-[var(--shadow-card)]">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em]">运动指标</h2>
          <p className="mb-3 text-[11px] text-muted-foreground">移动时间与总耗时分别统计</p>

          {activity.notes ? (
            <div className="mb-3 rounded-2xl bg-secondary/60 px-3.5 py-2.5">
              <div className="mb-0.5 text-[10px] font-semibold text-muted-foreground">活动备注</div>
              <p className="text-[11.5px] leading-relaxed text-foreground/75">{activity.notes}</p>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-2">
            {view.tiles.map((tile) => (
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

          {view.environment.length ? (
            <div className="mt-2 grid grid-cols-1 gap-1 rounded-2xl bg-secondary/40 px-3 py-2 text-[9.5px]">
              {view.environment.map((item) => (
                <div key={item.label} className="flex items-baseline justify-between gap-2">
                  <span className="text-muted-foreground">{item.label}</span>
                  <span className="font-semibold tabular-nums text-foreground/80">{item.value}</span>
                </div>
              ))}
            </div>
          ) : null}

          <div className="mt-3.5 border-t border-border/60 pt-3">
            <div className="mb-2 flex items-baseline justify-between">
              <span className="text-[12px] font-semibold">心率区间</span>
              <span className="text-[10px] text-muted-foreground">Karvonen 58–192</span>
            </div>
            <ul className="flex flex-col gap-[5px]">
              {view.zones.map((zone) => (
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
                        width: `${Math.max(1, (zone.pct / Math.max(1, ...view.zones.map((z) => z.pct))) * 100)}%`,
                        background: zone.color,
                      }}
                    />
                  </span>
                  <span className="text-right text-[10px] font-semibold tabular-nums">
                    {((zone.pct / view.zoneTotal) * 100).toFixed(0)}%
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>

      <div className="mt-3.5">
        <ProfileChart
          key={activity.slug}
          points={view.routePoints}
          distanceKm={activity.distanceKm}
          maxAltitude={activity.maxAltitudeM}
          avgHr={activity.avgHr}
          avgSpeed={activity.avgSpeedKmh}
        />
      </div>

      {activity.photos.length > 0 || admin ? (
        <div className="mt-3.5">
          <ActivityPhotos
            slug={activity.slug}
            photos={activity.photos}
            admin={admin}
            title={activity.title}
          />
        </div>
      ) : null}

      {view.hasSplits || view.matches.length ? (
        <div id="compare" className="mt-3.5 flex flex-col gap-3.5">
          {view.hasSplits ? (
            <SplitsPanel splitsByStep={view.splitsByStep} distanceKm={activity.distanceKm} />
          ) : null}

          {view.matches.length ? (
            <section className="flex h-full flex-col rounded-[28px] border border-border/80 bg-card px-[22px] py-4 shadow-[var(--shadow-card)]">
              <div className="flex items-baseline justify-between">
                <h2 className="text-[15px] font-semibold tracking-[-0.01em]">同路线对比</h2>
                <span className="text-[10px] text-muted-foreground">
                  {view.matches.length} 条匹配 · 起点 ≤600m / 距离 ±15%
                </span>
              </div>
              <p className="mb-3 text-[11px] text-muted-foreground">
                点击一条作为幽灵，地图上会叠出虚线
              </p>

              <div className="flex flex-col">
                <div className="grid grid-cols-[46px_minmax(0,1fr)_64px] items-center gap-2 px-2.5 pb-1.5 text-[10px] font-semibold text-muted-foreground sm:grid-cols-[54px_minmax(0,1fr)_72px_72px_56px_88px] sm:gap-3">
                  <span>日期</span>
                  <span>路线</span>
                  <span className="hidden text-right sm:block">距离</span>
                  <span className="hidden text-right sm:block">均速</span>
                  <span className="hidden text-right sm:block">心率</span>
                  <span className="text-right">用时差</span>
                </div>
                <ul className="flex flex-col gap-1">
                  {view.matches.slice(0, 6).map((m) => {
                    const active = ghost?.slug === m.slug;
                    const delta = m.durationSec - activity.durationSec;
                    return (
                      <li key={m.slug}>
                        <Link
                          href={
                            active
                              ? `/tracks/${activity.slug}#compare`
                              : `/tracks/${activity.slug}?ghost=${m.slug}#compare`
                          }
                          className={cn(
                            "group grid grid-cols-[46px_minmax(0,1fr)_64px] items-center gap-2 rounded-xl px-2.5 py-2 transition-colors sm:grid-cols-[54px_minmax(0,1fr)_72px_72px_56px_88px] sm:gap-3",
                            active ? "bg-[var(--brand-soft)]/60" : "hover:bg-secondary/60"
                          )}
                        >
                          <span className="text-[10.5px] tabular-nums text-muted-foreground">
                            {m.date.slice(5)}
                          </span>
                          <span className="min-w-0 truncate text-[12px] font-semibold">{m.title}</span>
                          <span className="hidden text-right text-[10.5px] tabular-nums text-muted-foreground sm:block">
                            {m.distanceKm.toFixed(1)} km
                          </span>
                          <span className="hidden text-right text-[11px] font-semibold tabular-nums text-foreground sm:block">
                            {m.avgSpeed.toFixed(1)}
                          </span>
                          <span className="hidden text-right text-[11px] tabular-nums text-muted-foreground sm:block">
                            {m.avgHr ?? "—"}
                          </span>
                          <span
                            className={cn(
                              "text-right text-[11px] font-semibold tabular-nums",
                              delta < 0 ? "text-hiking" : "text-[var(--brand-ink)]"
                            )}
                          >
                            {delta < 0 ? "快" : "慢"} {formatSplitTime(Math.abs(delta))}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {ghost && view.compare.length ? (
                <div className="mt-3 border-t border-border/60 pt-3">
                  <div className="mb-2 flex items-baseline justify-between text-[10.5px] text-muted-foreground">
                    <span>每 5km 用时差（左 = 更快）</span>
                    <span>
                      幽灵 {ghost.startedAt.slice(5, 10)} · {formatNumber(ghost.distanceKm, 1)} km
                    </span>
                  </div>
                  <ul className="flex max-w-[880px] flex-col gap-1">
                    {view.compare.slice(0, 10).map((mark) => {
                      const delta = mark.deltaSec ?? 0;
                      const width = Math.min(50, (Math.abs(delta) / 300) * 50);
                      return (
                        <li
                          key={mark.km}
                          className="grid grid-cols-[44px_minmax(0,1fr)_70px] items-center gap-2 text-[10.5px] tabular-nums"
                        >
                          <span className="text-muted-foreground">{mark.km} km</span>
                          <span className="relative h-2 rounded-full bg-surface-3">
                            <span className="absolute inset-y-0 left-1/2 w-px bg-border" />
                            <span
                              className="absolute inset-y-0 rounded-full"
                              style={{
                                width: `${width}%`,
                                left: delta < 0 ? `${50 - width}%` : "50%",
                                background: delta < 0 ? "var(--hiking)" : "var(--brand)",
                              }}
                            />
                          </span>
                          <span
                            className={cn(
                              "text-right font-semibold",
                              delta < 0 ? "text-hiking" : "text-[var(--brand-ink)]"
                            )}
                          >
                            {delta < 0 ? "−" : "+"}
                            {formatSplitTime(Math.abs(delta))}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}
            </section>
          ) : null}
        </div>
      ) : null}

      <Comments term={activity.slug} />
    </div>
  );
}

/** 轨迹太短：按隐私配置裁剪后没有可展示的部分 */
function PrivacyRouteNotice() {
  return (
    <div className="grid h-full w-full place-items-center bg-card">
      <div className="px-6 text-center">
        <p className="text-sm font-semibold text-foreground">轨迹已按隐私策略隐藏</p>
        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
          按站长设置的隐私距离裁剪后，这条轨迹没有可显示的部分。
          <br />
          距离、爬升等统计数字不受影响。
        </p>
      </div>
    </div>
  );
}
