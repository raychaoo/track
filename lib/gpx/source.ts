import { getR2 } from "@/lib/db/raw";

/**
 * 原始 GPX 留档。
 *
 * 导入时把用户拖进来的文件原封不动存一份（R2 → `gpx/<slug>/original.gpx`），
 * 导出的就是这份字节，保证「导出的 GPX 和导入时一模一样」。
 * 本地 next dev 没有 R2 时落到 `data/gpx/<slug>.gpx`（已在 .gitignore 里）。
 *
 * CPU 约束：Cloudflare 免费套餐 10ms/请求，这里刻意避免把整份 GPX 读进 JS 内存：
 * - 写入用 Blob.stream() 直接交给 R2；
 * - 导出直接返回 R2 的 body 流，Worker 只做转发，不解析、不拼接。
 */

const PREFIX = "gpx";

export function gpxSourceKey(slug: string): string {
  return `${PREFIX}/${slug}/original.gpx`;
}

/** 只有开发态才允许写本地磁盘：线上没有 R2 就是没留档，不能假装写了文件 */
function localAllowed(): boolean {
  return process.env.NODE_ENV !== "production";
}

async function localFilePath(slug: string): Promise<string> {
  const path = await import("node:path");
  return path.join(process.cwd(), "data", "gpx", `${slug}.gpx`);
}

/** 保存原始文件；失败不阻断导入（老环境可能没有 R2 绑定） */
export async function saveGpxSource(slug: string, source: Blob): Promise<boolean> {
  const bucket = await getR2();
  if (bucket) {
    const key = gpxSourceKey(slug);
    const httpMetadata = { contentType: "application/gpx+xml" };
    try {
      // 流式写入：不在 isolate 里复制整份文件
      await bucket.put(key, source.stream(), { httpMetadata });
      return true;
    } catch {
      // 个别运行时对未知长度的流不友好，退回一次性写入
      try {
        await bucket.put(key, await source.arrayBuffer(), { httpMetadata });
        return true;
      } catch {
        /* 落到本地兜底 */
      }
    }
  }

  if (!localAllowed()) return false;
  try {
    const fs = await import("node:fs/promises");
    const path = await import("node:path");
    const dir = path.join(process.cwd(), "data", "gpx");
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(await localFilePath(slug), Buffer.from(await source.arrayBuffer()));
    return true;
  } catch {
    return false;
  }
}

/**
 * 打开原始文件流；没有留档（历史数据 / 没绑定 R2）时返回 null，调用方自行重建。
 * 返回的是 R2 body 流本身，路由层直接塞进 Response，避免整份字节进出 JS 堆。
 */
export async function openGpxSource(slug: string): Promise<ReadableStream | null> {
  const bucket = await getR2();
  if (bucket) {
    try {
      const object = await bucket.get(gpxSourceKey(slug));
      if (object) return object.body;
    } catch {
      /* 读不到就走重建 */
    }
    // 线上 R2 已绑定就别再碰本地文件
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
