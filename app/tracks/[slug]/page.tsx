import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TrackDetailView } from "@/components/tracks/TrackDetailView";
import { isAdmin } from "@/lib/auth/guard";
import { getStore, listSummariesCached } from "@/lib/db";
import { stripPreview } from "@/lib/data/client";
import { formatDate, formatNumber } from "@/lib/format";
import { isPlaceholderLocation } from "@/lib/geo/regions";

type Params = Promise<{ slug: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const store = await getStore();
  const [activity, admin] = await Promise.all([store.getBySlug(slug), isAdmin()]);
  if (!activity) return { title: "轨迹未找到" };
  // 不可见轨迹的标题 / 地点也不应该出现在页面 <title> 里
  if (!activity.visible && !admin) {
    return { title: "轨迹不可见", robots: { index: false, follow: false } };
  }
  const region = activity.region ?? null;
  const location = isPlaceholderLocation(activity.location)
    ? region?.label
    : activity.location!.trim();
  return {
    title: activity.title,
    description: `${formatDate(activity.startedAt)}${location ? ` · ${location}` : ""} · ${formatNumber(activity.distanceKm, 1)} km · 爬升 ${formatNumber(activity.elevationGainM ?? 0, 0)} m`,
  };
}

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
  const [activity, all, admin] = await Promise.all([
    store.getBySlug(slug),
    listSummariesCached(),
    isAdmin(),
  ]);
  if (!activity) notFound();

  // 同路线不再是「把 82 条轨迹全读出来算起点距离」，而是导入时归好的组 id 直接查。
  // 可见性筛选与地图裁剪在客户端视图里做。
  const groupHeads = activity.routeGroup ? await store.listGroup(activity.routeGroup) : [];
  const ghostActivity = ghostSlug ? await store.getBySlug(ghostSlug) : null;

  return (
    <TrackDetailView
      activity={activity}
      ghostActivity={ghostActivity}
      groupHeads={groupHeads}
      all={stripPreview(all)}
      admin={admin}
    />
  );
}
