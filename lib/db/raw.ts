import type { D1Database } from "./d1";

/** 直接拿 D1 binding（写路径用，不走只读 store） */
export async function getD1(): Promise<D1Database | null> {
  try {
    const mod = (await import("@opennextjs/cloudflare")) as unknown as {
      getCloudflareContext: (opts?: { async?: boolean }) => unknown;
    };
    const ctx = (await mod.getCloudflareContext({ async: true })) as
      | { env?: Record<string, unknown> }
      | undefined;
    return (ctx?.env?.DB as D1Database | undefined) ?? null;
  } catch {
    return null;
  }
}
