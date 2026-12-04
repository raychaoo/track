import type { D1Database } from "./d1";

/** 只声明用到的 R2 子集，避免为类型再拖一个 workers-types 依赖 */
export interface R2Bucket {
  get(key: string): Promise<R2Object | null>;
  put(
    key: string,
    value: ArrayBuffer | ReadableStream | string,
    options?: { httpMetadata?: { contentType?: string } }
  ): Promise<unknown>;
  delete(key: string): Promise<void>;
}

export interface R2Object {
  body: ReadableStream;
  httpMetadata?: { contentType?: string; contentEncoding?: string };
  /** 对象内容的 ETag（带引号，可直接当 HTTP ETag 用） */
  httpEtag?: string;
}

interface CloudflareEnv {
  DB?: D1Database;
  PHOTOS?: R2Bucket;
}

async function cloudflareEnv(): Promise<CloudflareEnv | null> {
  try {
    const mod = (await import("@opennextjs/cloudflare")) as unknown as {
      getCloudflareContext: (opts?: { async?: boolean }) => unknown;
    };
    const ctx = (await mod.getCloudflareContext({ async: true })) as
      | { env?: CloudflareEnv }
      | undefined;
    return ctx?.env ?? null;
  } catch {
    return null;
  }
}

/** 直接拿 D1 binding（写路径用，不走只读 store）。
 *  和只读侧保持一致：只有显式 TRACK_DB=d1 才连 D1，
 *  否则本地 next dev 会拿到一个空的 miniflare binding，写入与页面读取对不上。 */
export async function getD1(): Promise<D1Database | null> {
  if (process.env.TRACK_DB !== "d1") return null;
  const env = await cloudflareEnv();
  return env?.DB ?? null;
}

/** 活动图片走 R2；本地没有绑定时返回 null，导入流程会降级为“不保存图片” */
export async function getR2(): Promise<R2Bucket | null> {
  const env = await cloudflareEnv();
  return env?.PHOTOS ?? null;
}
