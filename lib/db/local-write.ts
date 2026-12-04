import fs from "node:fs/promises";
import path from "node:path";
import { boundsOf, previewPath, type GpxStats } from "@/lib/gpx/parse";
import { decodeSplits, type EncodedSplits } from "@/lib/data/splits";
import { compactPreview } from "@/lib/map/preview";
import { isAllowedImage } from "@/lib/photos/allowed";
import type { Activity, Photo, RouteBounds, Sport, TrackPoint } from "@/lib/types";

/**
 * 本地 next dev 没有 D1 / R2 binding 时的兜底写路径。
 * 数据写到 data/local-activities.json（已在 .gitignore 里），
 * 线上 / wrangler preview 仍然走 D1 + R2，不会触发这里。
 */
const DATA_DIR = path.join(process.cwd(), "data");
const FILE = path.join(DATA_DIR, "local-activities.json");
const PHOTOS_FILE = path.join(DATA_DIR, "local-photos.json");
const PRIVACY_FILE = path.join(DATA_DIR, "local-privacy.json");
const UPLOAD_DIR = path.join(DATA_DIR, "uploads");

/** 本地文件保留完整点集（线上这部分在 R2，见 lib/gpx/points.ts） */
interface StoredRoute {
  points: TrackPoint[];
  bounds: RouteBounds | null;
  preview: string;
}

interface StoredActivity extends Omit<Activity, "route" | "hasPoints"> {
  route: StoredRoute;
}

interface LocalFile {
  activities?: StoredActivity[];
}

type LocalPhotoMap = Record<string, Photo[]>;

export interface LocalWriteInput {
  title: string;
  sport: Sport;
  startedAt: string;
  location: string | null;
  notes: string | null;
  stats: GpxStats;
  gpxCreator: string | null;
  gpxName: string | null;
  gpxType: string | null;
  splits: EncodedSplits;
  hrZones: number[];
  /** 站长在导入页设置的起 / 终点隐私裁剪（米） */
  hideStartM?: number;
  hideEndM?: number;
}

export interface LocalWriteResult {
  slug: string;
  photo: { saved: boolean; message?: string };
}

async function readFile(): Promise<StoredActivity[]> {
  try {
    const raw = await fs.readFile(FILE, "utf8");
    const parsed = JSON.parse(raw) as LocalFile;
    return Array.isArray(parsed.activities) ? parsed.activities : [];
  } catch {
    return [];
  }
}

async function writeFile(activities: StoredActivity[]): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(FILE, JSON.stringify({ activities }), "utf8");
}

/** 给 seed 里的活动补图时只记 override，不复制整条轨迹 */
async function readPhotoMap(): Promise<LocalPhotoMap> {
  try {
    const raw = await fs.readFile(PHOTOS_FILE, "utf8");
    const parsed = JSON.parse(raw) as LocalPhotoMap;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function writePhotoMap(map: LocalPhotoMap): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(PHOTOS_FILE, JSON.stringify(map), "utf8");
}

function extOf(file: File): string {
  const fromName = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (fromName && /^[a-z0-9]{2,5}$/.test(fromName)) return fromName;
  if (file.type === "image/png") return "png";
  if (file.type === "image/webp") return "webp";
  if (file.type === "image/gif") return "gif";
  return "jpg";
}

async function savePhoto(slug: string, photo: File | null): Promise<Photo | null> {
  if (!photo || photo.size === 0 || !isAllowedImage(photo.type)) return null;
  if (photo.size > 8 * 1024 * 1024) return null;
  const id = `ph-${crypto.randomUUID()}`;
  const filename = `${id}.${extOf(photo)}`;
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  await fs.writeFile(path.join(UPLOAD_DIR, filename), Buffer.from(await photo.arrayBuffer()));
  return {
    id,
    key: `local:${filename}`,
    caption: `导入：${slug}`,
    width: null,
    height: null,
    takenAt: null,
  };
}

export async function writeLocalImport(
  input: LocalWriteInput,
  photo: File | null,
  slug: string,
  points: TrackPoint[]
): Promise<LocalWriteResult> {
  const activities = await readFile();
  const id = `imp-${slug}`;

  const savedPhoto = await savePhoto(slug, photo);
  const photos: Photo[] = savedPhoto ? [savedPhoto] : [];

  const activity: StoredActivity = {
    id,
    slug,
    title: input.title,
    sport: input.sport,
    startedAt: input.startedAt,
    endedAt: input.stats.endedAt,
    location: input.location,
    distanceKm: input.stats.distanceKm,
    durationSec: input.stats.durationSec,
    elapsedSec: input.stats.elapsedSec,
    elevationGainM: input.stats.elevationGainM,
    descentM: input.stats.descentM,
    maxAltitudeM: input.stats.maxAltitudeM,
    minAltitudeM: input.stats.minAltitudeM,
    avgSpeedKmh: input.stats.avgSpeedKmh,
    maxSpeedKmh: input.stats.maxSpeedKmh,
    avgHr: input.stats.avgHr,
    maxHr: input.stats.maxHr,
    avgTempC: input.stats.avgTempC,
    minTempC: input.stats.minTempC,
    maxTempC: input.stats.maxTempC,
    avgCadence: input.stats.avgCadence,
    maxCadence: input.stats.maxCadence,
    avgPower: input.stats.avgPower,
    maxPower: input.stats.maxPower,
    gpxCreator: input.gpxCreator,
    gpxName: input.gpxName,
    gpxType: input.gpxType,
    calories: null,
    source: "GPX 导入（本地）",
    notes: input.notes,
    route: {
      points,
      bounds: points.length ? boundsOf(points) : null,
      preview: compactPreview(previewPath(points), 160),
    },
    splits: decodeSplits(input.splits),
    hrZoneSeconds: input.hrZones,
    visible: true,
    hideStartM: input.hideStartM ?? 0,
    hideEndM: input.hideEndM ?? 0,
    // 新导入的活动默认允许评论，与 D1 的 DEFAULT 1 保持一致
    commentsEnabled: true,
    weather: null,
    photos,
  };

  const next = [activity, ...activities].sort((a, b) =>
    a.startedAt < b.startedAt ? 1 : -1
  );
  await writeFile(next);

  return {
    slug,
    photo: savedPhoto
      ? { saved: true }
      : photo
        ? { saved: false, message: "本地模式未保存图片" }
        : { saved: false },
  };
}

function removeLocalPhotoFile(key: string): void {
  if (!key.startsWith("local:")) return;
  const filename = path.basename(key.slice("local:".length));
  void fs.unlink(path.join(UPLOAD_DIR, filename)).catch(() => {
    /* 文件可能已经被手动删除 */
  });
}

async function activityExists(slug: string): Promise<boolean> {
  const activities = await readFile();
  if (activities.some((activity) => activity.slug === slug)) return true;
  try {
    const seed = JSON.parse(
      await fs.readFile(path.join(DATA_DIR, "seed.json"), "utf8")
    ) as LocalFile;
    return Boolean(seed.activities?.some((activity) => activity.slug === slug));
  } catch {
    return false;
  }
}

export async function findLocalPhoto(
  id: string
): Promise<{ key: string } | null> {
  const activities = await readFile();
  for (const activity of activities) {
    const photo = activity.photos?.find((p) => p.id === id);
    if (photo) return { key: photo.key };
  }

  const overrides = await readPhotoMap();
  for (const photos of Object.values(overrides)) {
    const photo = photos.find((p) => p.id === id);
    if (photo) return { key: photo.key };
  }
  return null;
}

export async function addLocalPhoto(
  slug: string,
  photo: File
): Promise<{ ok: boolean; message?: string }> {
  if (!photo || photo.size === 0) return { ok: false, message: "没有收到图片" };
  if (!isAllowedImage(photo.type)) {
    return { ok: false, message: "只支持 PNG / JPG / WebP / GIF 图片" };
  }
  if (photo.size > 8 * 1024 * 1024) {
    return { ok: false, message: "图片不能超过 8MB" };
  }

  if (!(await activityExists(slug))) {
    return { ok: false, message: "活动不存在" };
  }

  const saved = await savePhoto(slug, photo);
  if (!saved) return { ok: false, message: "图片保存失败" };

  const overrides = await readPhotoMap();
  overrides[slug] = [...(overrides[slug] ?? []), saved];
  await writePhotoMap(overrides);
  return { ok: true };
}

export async function deleteLocalPhoto(id: string): Promise<boolean> {
  const activities = await readFile();
  let foundInline = false;

  const next = activities.map((activity) => {
    const photos = activity.photos ?? [];
    const target = photos.find((p) => p.id === id);
    if (!target) return activity;
    foundInline = true;
    removeLocalPhotoFile(target.key);
    return { ...activity, photos: photos.filter((p) => p.id !== id) };
  });

  if (foundInline) {
    await writeFile(next);
    return true;
  }

  const overrides = await readPhotoMap();
  for (const [slug, photos] of Object.entries(overrides)) {
    const target = photos.find((p) => p.id === id);
    if (!target) continue;
    removeLocalPhotoFile(target.key);
    overrides[slug] = photos.filter((p) => p.id !== id);
    await writePhotoMap(overrides);
    return true;
  }

  return false;
}

export async function readLocalPhoto(key: string): Promise<Buffer | null> {
  if (!key.startsWith("local:")) return null;
  const filename = path.basename(key.slice("local:".length));
  try {
    return await fs.readFile(path.join(UPLOAD_DIR, filename));
  } catch {
    return null;
  }
}

export interface LocalPrivacyPatch {
  visible?: boolean;
  hideStartM?: number;
  hideEndM?: number;
  commentsEnabled?: boolean;
}

/** 本地开发时把站长的隐私设置写进 data/local-privacy.json（线上走 D1） */
export async function setLocalPrivacy(slug: string, patch: LocalPrivacyPatch): Promise<void> {
  let map: Record<string, boolean | LocalPrivacyPatch> = {};
  try {
    const parsed = JSON.parse(await fs.readFile(PRIVACY_FILE, "utf8")) as Record<
      string,
      boolean | LocalPrivacyPatch
    >;
    if (parsed && typeof parsed === "object") map = parsed;
  } catch {
    /* 第一次修改 */
  }
  const current = map[slug];
  const merged: LocalPrivacyPatch =
    typeof current === "boolean" ? { visible: current } : { ...(current ?? {}) };
  map[slug] = { ...merged, ...patch };
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(PRIVACY_FILE, JSON.stringify(map), "utf8");
}

export function mimeFromName(name: string): string {
  const ext = path.extname(name).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".gif") return "image/gif";
  return "image/jpeg";
}
