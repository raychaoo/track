import type { D1Database } from "@/lib/db/d1";
import { getR2 } from "@/lib/db/raw";
import type { ImportPhotoResult } from "@/lib/import/types";
import { isAllowedImage } from "./allowed";

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

function extOf(file: File): string {
  const fromName = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (fromName && /^[a-z0-9]{2,5}$/.test(fromName)) return fromName;
  if (file.type === "image/png") return "png";
  if (file.type === "image/webp") return "webp";
  if (file.type === "image/gif") return "gif";
  return "jpg";
}

function validatePhoto(photo: File): ImportPhotoResult {
  if (!isAllowedImage(photo.type) || photo.size === 0) {
    return { saved: false, message: "只支持 PNG / JPG / WebP / GIF 图片" };
  }
  if (photo.size > MAX_PHOTO_BYTES) {
    return { saved: false, message: "图片不能超过 8MB" };
  }
  return { saved: true };
}

export interface StoredPhoto {
  id: string;
  key: string;
}

/** D1 + R2 共用的活动图片写入：先落 R2，再记 activity_photos */
export async function saveActivityPhoto(
  db: D1Database,
  activityId: string,
  slug: string,
  photo: File
): Promise<ImportPhotoResult & { photo?: StoredPhoto }> {
  const valid = validatePhoto(photo);
  if (!valid.saved) return valid;

  const bucket = await getR2();
  if (!bucket) {
    return { saved: false, message: "当前环境没有绑定 R2，图片未保存" };
  }

  const key = `activities/${slug}/${crypto.randomUUID()}.${extOf(photo)}`;
  try {
    await bucket.put(key, await photo.arrayBuffer(), {
      httpMetadata: { contentType: photo.type },
    });

    const count = await db
      .prepare(`SELECT COUNT(*) AS n FROM activity_photos WHERE activity_id = ?`)
      .bind(activityId)
      .first<{ n: number }>();
    const id = `ph-${crypto.randomUUID()}`;

    await db
      .prepare(
        `INSERT INTO activity_photos (id, activity_id, r2_key, caption, width, height, taken_at, sort)
         VALUES (?, ?, ?, NULL, NULL, NULL, NULL, ?)`
      )
      .bind(id, activityId, key, count?.n ?? 0)
      .run();

    return { saved: true, photo: { id, key } };
  } catch {
    return { saved: false, message: "图片上传失败" };
  }
}

/** 删除时 R2 对象和 D1 行都清理；R2 删除失败不阻塞行删除，最多留一个孤儿对象 */
export async function removeActivityPhoto(
  db: D1Database,
  photoId: string
): Promise<boolean> {
  const row = await db
    .prepare(`SELECT r2_key FROM activity_photos WHERE id = ?`)
    .bind(photoId)
    .first<{ r2_key: string }>();
  if (!row) return false;

  const bucket = await getR2();
  if (bucket) {
    try {
      await bucket.delete(row.r2_key);
    } catch {
      /* 对象已经不在也不影响记录删除 */
    }
  }

  await db.prepare(`DELETE FROM activity_photos WHERE id = ?`).bind(photoId).run();
  return true;
}
