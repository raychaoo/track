import { getR2 } from "@/lib/db/raw";
import type { TrackPoint } from "@/lib/types";
import { decodePoints, encodePoints, MAX_POINTS, type PointsFile } from "./points-format";

/**
 * 全量轨迹点：放 R2，详情页与 GPX 重建按需取。
 *
 * 为什么不再放 D1：一条 30km 的骑行有 3000+ 点，JSON 约 200KB，82 条合计 2.6MB。
 * 详情页只需要「当前这一条」，把它塞进 D1 的结果是每次列表查询都要绕着它走，
 * 而 R2 的「一个 key 一个对象」正好匹配这个访问模式，且转发是流式的，
 * Worker 不解析、不复制，CPU 几乎为零。
 *
 * 存储格式：gzip 过的 JSON（`Content-Encoding: gzip` 交给浏览器解压），
 * 服务端要用（重建 GPX）时才 DecompressionStream 解一次。
 */

export { decodePoints, encodePoints, MAX_POINTS };
export type { PointsFile };

export function pointsKey(slug: string): string {
  return `points/${slug}/points.json.gz`;
}

/** 只有开发态才允许写本地磁盘：线上没有 R2 就是没存，不能假装写成功 */
function localAllowed(): boolean {
  return process.env.NODE_ENV !== "production";
}

async function localFilePath(slug: string): Promise<string> {
  const path = await import("node:path");
  return path.join(process.cwd(), "data", "points", `${slug}.json.gz`);
}

/** gzip 一份文本（浏览器与服务端共用，Workers 有 CompressionStream） */
export async function gzipText(text: string): Promise<ArrayBuffer> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}

async function gunzipStream(stream: ReadableStream): Promise<string> {
  return new Response(stream.pipeThrough(new DecompressionStream("gzip"))).text();
}

/** 解一个刚上传的 gzip 点对象（本地开发写 local-activities.json 时才用） */
export async function readPointsBlob(blob: Blob): Promise<TrackPoint[]> {
  try {
    return decodePoints(await gunzipStream(blob.stream()));
  } catch {
    return [];
  }
}

/**
 * 保存全量点。传 gzip 后的字节（浏览器里压好再传，服务端不做压缩）。
 * 失败时调用方决定是否回滚。
 */
export async function savePoints(slug: string, body: Blob | ArrayBuffer): Promise<boolean> {
  const bucket = await getR2();
  if (bucket) {
    const key = pointsKey(slug);
    const httpMetadata = { contentType: "application/json" };
    try {
      const value = body instanceof Blob ? body.stream() : body;
      await bucket.put(key, value, { httpMetadata });
      return true;
    } catch {
      try {
        await bucket.put(key, body instanceof Blob ? await body.arrayBuffer() : body, {
          httpMetadata,
        });
        return true;
      } catch {
        /* 掉到本地兜底 */
      }
    }
  }

  if (!localAllowed()) return false;
  try {
    const fs = await import("node:fs/promises");
    const path = await import("node:path");
    const file = await localFilePath(slug);
    await fs.mkdir(path.dirname(file), { recursive: true });
    const bytes =
      body instanceof Blob ? new Uint8Array(await body.arrayBuffer()) : new Uint8Array(body);
    await fs.writeFile(file, bytes);
    return true;
  } catch {
    return false;
  }
}

/** 打开 gzip 点流，路由层直接塞进 Response（带 Content-Encoding: gzip） */
export async function openPoints(slug: string): Promise<ReadableStream | null> {
  const bucket = await getR2();
  if (bucket) {
    try {
      const object = await bucket.get(pointsKey(slug));
      if (object) return object.body;
    } catch {
      /* 读不到就走降级 */
    }
    return null;
  }

  if (!localAllowed()) return null;
  try {
    const fs = await import("node:fs/promises");
    const buffer = await fs.readFile(await localFilePath(slug));
    return new Blob([new Uint8Array(buffer)]).stream();
  } catch {
    return null;
  }
}

/** 导入写库失败时回滚已写入的点对象，避免 R2 里堆孤儿 */
export async function deletePoints(slug: string): Promise<void> {
  const bucket = await getR2();
  if (bucket) {
    try {
      await bucket.delete(pointsKey(slug));
    } catch {
      /* 删不掉也不影响主流程 */
    }
    return;
  }
  if (!localAllowed()) return;
  try {
    const fs = await import("node:fs/promises");
    await fs.unlink(await localFilePath(slug));
  } catch {
    /* 文件可能本来就不存在 */
  }
}

/** 服务端解出点集（GPX 重建 / 兜底接口用）；拿不到返回 null */
export async function readPoints(slug: string): Promise<TrackPoint[] | null> {
  const bucket = await getR2();
  if (bucket) {
    try {
      const object = await bucket.get(pointsKey(slug));
      if (!object) return null;
      return decodePoints(await gunzipStream(object.body));
    } catch {
      return null;
    }
  }

  if (!localAllowed()) return null;
  try {
    const fs = await import("node:fs/promises");
    const buffer = await fs.readFile(await localFilePath(slug));
    const stream = new Blob([new Uint8Array(buffer)]).stream();
    return decodePoints(await gunzipStream(stream));
  } catch {
    return null;
  }
}
