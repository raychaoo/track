/**
 * 城市边界数据（原 `data/china-cities.json`，约 868KB）的加载入口。
 *
 * 这份数据以前是 `regions.ts` 的顶层 import，会同时出现在 Worker bundle 和
 * `/import` 的客户端 chunk 里（gzip 也有 252KB）。现在它只在 R2 里存一份：
 *
 *   R2  track-photos → geo/china-cities.json.gz
 *
 * 读取路径按运行时分三种：
 * 1. 浏览器：GET `/api/geo/cities`（Worker 直接转发 R2 的 gzip 字节，边缘缓存 1 小时）；
 * 2. Worker：走 `PHOTOS` binding 直接读对象，不额外发 HTTP 请求；
 * 3. 本地 `next dev`（没有 R2 binding）：读仓库里的 `data/china-cities.json`，
 *    用 `process.getBuiltinModule` 拿 fs，避免把 `node:fs` 静态 import 进客户端图。
 *
 * 仓库里的 JSON 只作为「源数据 + 更新依据」保留，不再被任何打包产物引用。
 */
import type { CityGeoFile, CityPolygonData } from "./regions-types";
import { getR2 } from "@/lib/db/raw";

export type { CityGeoFile, CityPolygonData };

/** R2 对象 key：gzip 过的 china-cities.json，content-type 为 application/json */
export const CITY_GEO_KEY = "geo/china-cities.json.gz";

/** 浏览器侧的读取入口（同源，Worker 转发 R2 字节） */
export const CITY_GEO_ROUTE = "/api/geo/cities";

/** 本地源数据；只在没有 R2 的 `next dev` 里读 */
const LOCAL_SOURCE = "data/china-cities.json";

let cached: Promise<CityPolygonData[]> | null = null;

/**
 * 首次调用触发加载，之后复用同一个 Promise（Worker 内按 isolate 缓存）。
 * 失败不落缓存：下次调用会重试，本次先按「没有城市数据」降级，不让页面 500。
 */
export function loadCities(): Promise<CityPolygonData[]> {
  if (!cached) {
    cached = loadCitiesOnce().catch((error) => {
      cached = null;
      console.warn("[geo] 城市边界数据加载失败，本次不做省市归属", error);
      return [];
    });
  }
  return cached;
}

async function loadCitiesOnce(): Promise<CityPolygonData[]> {
  // 1. Worker：直接读 R2 binding
  const fromR2 = await readCitiesFromR2();
  if (fromR2) return fromR2;

  // 2. 浏览器：走同源路由
  if (typeof window !== "undefined") {
    const res = await fetch(CITY_GEO_ROUTE);
    if (!res.ok) throw new Error(`GET ${CITY_GEO_ROUTE} → ${res.status}`);
    const data = (await res.json()) as CityGeoFile;
    return data.cities;
  }

  // 3. 本地 next dev：没有 binding，读仓库源文件
  return readCitiesFromDisk();
}

/** R2 里的对象（gzip）。路由直接转发它，Worker 不做 JSON.parse */
export async function getCityGeoObject(): Promise<{
  body: ReadableStream;
  etag?: string;
} | null> {
  try {
    const r2 = await getR2();
    if (!r2) return null;
    const object = await r2.get(CITY_GEO_KEY);
    if (!object) return null;
    return { body: object.body, etag: object.httpEtag };
  } catch {
    return null;
  }
}

async function readCitiesFromR2(): Promise<CityPolygonData[] | null> {
  const object = await getCityGeoObject();
  if (!object) return null;
  // R2 里存的是 gzip 字节：流式解压再解析，Worker 不复制整块 buffer
  const stream = object.body.pipeThrough(new DecompressionStream("gzip"));
  const data = (await new Response(stream).json()) as CityGeoFile;
  return data.cities;
}

interface NodeFsModule {
  readFile(path: string, encoding: "utf8"): Promise<string>;
}

/**
 * 本地开发的兜底：`next dev` 跑在 Node 上，但没有 R2 binding。
 * 用 `process.getBuiltinModule` 而不是 `import("node:fs/promises")`，
 * 这样 Turbopack 不会把 fs 打进浏览器产物。
 */
async function readCitiesFromDisk(): Promise<CityPolygonData[]> {
  const proc = (globalThis as { process?: { getBuiltinModule?: (id: string) => unknown } }).process;
  const fs = proc?.getBuiltinModule?.("node:fs/promises") as NodeFsModule | undefined;
  if (!fs) throw new Error("没有可用的城市边界数据源（R2 / 浏览器路由 / 本地文件都不可用）");
  const file = `${process.cwd()}/${LOCAL_SOURCE}`;
  const data = JSON.parse(await fs.readFile(file, "utf8")) as CityGeoFile;
  return data.cities;
}
