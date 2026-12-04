import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CommentsPanel } from "@/components/comments/CommentsPanel";
import { ActivityPhotos } from "@/components/tracks/ActivityPhotos";
import { ActivitySwitcher } from "@/components/tracks/ActivitySwitcher";
import { DetailMap } from "@/components/tracks/DetailMap";
import { DetailProfile } from "@/components/tracks/DetailProfile";
import { EditActivityButton } from "@/components/tracks/EditActivityButton";
import { ExportDialog } from "@/components/tracks/ExportDialog";
import { GhostCompare } from "@/components/tracks/GhostCompare";
import { MotionScope } from "@/components/motion/MotionScope";
import { PosterDialog } from "@/components/tracks/PosterDialog";
import { PrivacySettingsButton } from "@/components/tracks/PrivacySettingsButton";
import { SplitsPanel } from "@/components/tracks/SplitsPanel";
import { TrackPointsProvider } from "@/components/tracks/TrackPointsProvider";
import { VisibilityToggle } from "@/components/tracks/VisibilityToggle";
import { WeatherLine } from "@/components/tracks/WeatherLine";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { isAdmin } from "@/lib/auth/guard";
import { getCommentsEnabled } from "@/lib/comments/settings";
import { getStore, listSummariesCached } from "@/lib/db";
import { hrZonesFromSeconds } from "@/lib/data/insights";
import type { SameRouteMatch } from "@/lib/data/sameRoute";
import { formatSplitTime } from "@/lib/data/splits";
import { maskedPreview } from "@/lib/map/outline";
// 只引轻量判断：regions.ts 会连带加载 868KB 城市边界数据，页面渲染路径不需要
import { isPlaceholderLocation } from "@/lib/geo/place";
import {
  formatClock,
  formatDate,
  formatDateTime,
  formatDuration,
  formatNumber,
  formatTime,
  SPORT_LABEL,
} from "@/lib/format";
import { cn } from "@/lib/utils";

type Params = Promise<{ slug: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const store = await getStore();
  const activity = await store.getBySlug(slug);
  if (!activity) return { title: "轨迹未找到" };
  const region = activity.region ?? null;
  const location = isPlaceholderLocation(activity.location)
    ? region?.label
    : activity.location!.trim();
  return {
    title: activity.title,
    description: `${formatDate(activity.startedAt)}${location ? ` · ${location}` : ""} · ${formatNumber(activity.distanceKm, 1)} km · 爬升 ${formatNumber(activity.elevationGainM ?? 0, 0)} m`,
  };
}

const SPORT_BADGE: Record<string, string> = {
  cycling: "text-cycling border-cycling/30",
  hiking: "text-hiking border-hiking/30",
  other: "text-other border-other/30",
};

function first(v: string | string[] | undefined) {
  return Array.isArray(v) ? v[0] : v;
}

export default async function TrackPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const ghostSlug = first(sp.ghost) ?? null;

  const store = await getStore();
  const [activity, all, admin, commentsEnabled] = await Promise.all([
    store.getBySlug(slug),
    listSummariesCached(),
    isAdmin(),
    getCommentsEnabled(),
  ]);
  if (!activity) notFound();
  // 主理人隐藏的轨迹对访客一律 404（列表里也不会出现）
  if (activity.visible === false && !admin) notFound();

  // 评论：全站总开关 && 单条开关；主理人始终保留这一块（否则关掉后没入口点回来）
  const showComments = admin || (commentsEnabled && activity.commentsEnabled);

  // 旧数据 location 为空：用轨迹点离线反查省份 / 途经城市，详情页不再显示“未标注地点”
  const region = activity.region ?? null;
  const displayLocation = isPlaceholderLocation(activity.location)
    ? (region?.label ?? null)
    : activity.location!.trim();

  // 同路线不再是「把 82 条轨迹全读出来算起点距离」，而是导入时归好的组 id 直接查
  const groupHeads = activity.routeGroup ? await store.listGroup(activity.routeGroup) : [];
  const matches: SameRouteMatch[] = groupHeads
    .filter((head) => head.slug !== activity.slug)
    .map((head) => ({
      slug: head.slug,
      title: head.title,
      date: head.startedAt.slice(0, 10),
      distanceKm: head.distanceKm,
      durationSec: head.durationSec,
      avgSpeed:
        head.durationSec > 0 ? (head.distanceKm / head.durationSec) * 3600 : 0,
      avgHr: head.avgHr,
    }));

  // 幽灵对比只需要「哪一条、叫什么」，点集由客户端那一份 fetch 顺带取回来
  const ghostActivity = ghostSlug ? await store.getBySlug(ghostSlug) : null;
  const ghost = ghostActivity
    ? {
        slug: ghostActivity.slug,
        title: ghostActivity.title,
        sport: ghostActivity.sport,
        label: `${ghostActivity.startedAt.slice(5, 10)} ${ghostActivity.title}`,
      }
    : null;
  const ghostCompare = ghostActivity
    ? { label: ghostActivity.startedAt.slice(5, 10), distanceKm: ghostActivity.distanceKm }
    : null;

  // 分段与心率区间都是导入时算好的，这里只解码 —— 单请求少 4 次全量遍历
  const zones = hrZonesFromSeconds([activity.hrZoneSeconds]);
  const zoneTotal = zones.reduce((s, z) => s + z.pct, 0) || 1;
  const splitsByStep = activity.splits;
  const hasSplits = (splitsByStep[1]?.length ?? 0) > 0;

  // raw / decimals 只给单值指标：时间是 h/min、速度心率是「均 / 最」复合串，
  // 对复合串做数字滚动只会读出噪音
  const tiles: {
    label: string;
    value: string;
    unit: string;
    raw?: number;
    decimals?: number;
  }[] = [
    { label: "活动距离", value: activity.distanceKm.toFixed(2), raw: activity.distanceKm, decimals: 2, unit: "km" },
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
    { label: "累计爬升 (滤波降噪)", value: formatNumber(activity.elevationGainM ?? 0, 0), raw: activity.elevationGainM ?? 0, decimals: 0, unit: "m" },
    { label: "最高海拔", value: formatNumber(activity.maxAltitudeM ?? 0, 0), raw: activity.maxAltitudeM ?? 0, decimals: 0, unit: "m" },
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

  const options = all.slice(0, 60).map((a) => ({
    slug: a.slug,
    title: a.title,
    date: a.startedAt.slice(0, 10),
  }));

  // 海报用同一套隐私口径：访客看到的是裁剪后的轮廓，主理人看到完整轨迹
  const posterRoutePath =
    !admin && (activity.hideStartM || activity.hideEndM)
      ? maskedPreview(activity.route.outline ?? "", activity.hideStartM, activity.hideEndM) ||
        activity.route.preview
      : activity.route.preview;

  return (
    <TrackPointsProvider
      slug={activity.slug}
      ghostSlug={ghost?.slug ?? null}
      // 访客按站长配置裁掉首尾；主理人始终看完整轨迹
      hideStartM={admin ? 0 : activity.hideStartM}
      hideEndM={admin ? 0 : activity.hideEndM}
    >
    <div className="pt-5 max-sm:pt-4">
      <MotionScope className="contents">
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
          <p className="text-[12.5px] text-muted-foreground">{displayLocation ?? "未标注地点"}</p>
          <p className="mt-0.5 text-[10.5px] tabular-nums text-muted-foreground/85">
            {formatDateTime(activity.startedAt)}
            {activity.endedAt ? ` → ${formatTime(activity.endedAt)}` : ""}
            {" · 总耗时 "}
            {formatDuration(activity.elapsedSec ?? activity.durationSec)}
          </p>
          <WeatherLine weather={activity.weather} />
        </div>

        <div className="flex flex-none flex-wrap items-center justify-end gap-2 max-lg:w-full max-lg:justify-start">
          <ActivitySwitcher current={activity.slug} options={options} />
          {admin ? (
            <EditActivityButton
              slug={activity.slug}
              title={activity.title}
              location={displayLocation}
              notes={activity.notes}
            />
          ) : null}
          {admin ? <ExportDialog slug={activity.slug} /> : null}
          {admin ? (
            <PrivacySettingsButton
              slug={activity.slug}
              hideStartM={activity.hideStartM}
              hideEndM={activity.hideEndM}
              sport={activity.sport}
              title={activity.title}
            />
          ) : null}
          {admin ? (
            <VisibilityToggle slug={activity.slug} visible={activity.visible !== false} />
          ) : null}
          <PosterDialog
            slug={activity.slug}
            input={{
              title: activity.title,
              sportLabel: SPORT_LABEL[activity.sport],
              date: activity.startedAt.slice(0, 10),
              location: displayLocation,
              distanceKm: activity.distanceKm,
              durationLabel: formatDuration(activity.durationSec),
              elevationM: activity.elevationGainM ?? 0,
              avgSpeedKmh: activity.avgSpeedKmh ?? 0,
              // 海报也走同一套隐私口径：访客拿到的是裁剪后的轮廓
              routePath: posterRoutePath,
            }}
          />
          {matches.length ? (
            <Button asChild className="rounded-full">
              <a href={ghost ? `/tracks/${activity.slug}#compare` : `/tracks/${activity.slug}?ghost=${matches[0].slug}#compare`}>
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
          <DetailMap
            slug={activity.slug}
            sport={activity.sport}
            title={activity.title}
            ghost={ghost}
          />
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
            {tiles.map((tile) => (
              <div key={tile.label} className="rounded-2xl bg-secondary/60 px-3 py-2.5">
                <div className="text-[10px] text-muted-foreground">{tile.label}</div>
                <div className="mt-0.5 flex items-baseline gap-1 text-[17px] font-semibold tracking-[-0.02em] tabular-nums">
                  {tile.raw !== undefined ? (
                    <span data-count data-value={tile.raw} data-decimals={tile.decimals ?? 0}>
                      {tile.value}
                    </span>
                  ) : (
                    tile.value
                  )}
                  {tile.unit ? (
                    <i className="text-[9.5px] font-medium not-italic text-muted-foreground">
                      {tile.unit}
                    </i>
                  ) : null}
                </div>
              </div>
            ))}
          </div>

          {environment.length ? (
            <div className="mt-2 grid grid-cols-1 gap-1 rounded-2xl bg-secondary/40 px-3 py-2 text-[9.5px]">
              {environment.map((item) => (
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
                      data-grow="x"
                      className="block h-full rounded-full"
                      style={{
                        width: `${Math.max(1, (zone.pct / Math.max(1, ...zones.map((z) => z.pct))) * 100)}%`,
                        background: zone.color,
                      }}
                    />
                  </span>
                  <span className="text-right text-[10px] font-semibold tabular-nums">
                    <span data-count data-value={Math.round((zone.pct / zoneTotal) * 100)} data-decimals={0}>
                      {((zone.pct / zoneTotal) * 100).toFixed(0)}
                    </span>
                    %
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>

      <div className="mt-3.5">
        <DetailProfile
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

      {hasSplits || matches.length ? (
        <div id="compare" className="mt-3.5 flex flex-col gap-3.5">
          {hasSplits ? (
            <SplitsPanel splitsByStep={splitsByStep} distanceKm={activity.distanceKm} />
          ) : null}

        {matches.length ? (
        <section className="flex h-full flex-col rounded-[28px] border border-border/80 bg-card px-[22px] py-4 shadow-[var(--shadow-card)]">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[15px] font-semibold tracking-[-0.01em]">同路线对比</h2>
            <span className="text-[10px] text-muted-foreground">
              {matches.length} 条匹配 · 起点 ≤600m / 距离 ±15%
            </span>
          </div>
          <p className="mb-3 text-[11px] text-muted-foreground">点击一条作为幽灵，地图上会叠出虚线</p>

          {matches.length ? (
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
                {matches.slice(0, 6).map((m) => {
                  const active = ghost?.slug === m.slug;
                  const delta = m.durationSec - activity.durationSec;
                  return (
                    <li key={m.slug}>
                      <Link
                        href={active ? `/tracks/${activity.slug}#compare` : `/tracks/${activity.slug}?ghost=${m.slug}#compare`}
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
          ) : (
            <p className="rounded-2xl bg-secondary/60 px-4 py-6 text-center text-[11.5px] text-muted-foreground">
              还没有同路线的其他记录（起点 ≤600m、距离误差 ±15%、同运动类型）
            </p>
          )}

          <GhostCompare ghost={ghostCompare} />
        </section>
        ) : null}
        </div>
      ) : null}

      {showComments ? (
        <CommentsPanel
          term={activity.slug}
          enabled={activity.commentsEnabled}
          globalEnabled={commentsEnabled}
          admin={admin}
        />
      ) : null}
      </MotionScope>
    </div>
    </TrackPointsProvider>
  );
}
