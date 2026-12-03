/**
 * 100m 探索网格。
 *
 * 探索统计原来是「把每条轨迹的 overview_json 解析出来，再逐点算
 * round(lat/0.001):round(lon/0.001)」—— 列表页一半的 CPU 花在这里。
 * 现在改成导入时算一次、去重、base64(Int32 对) 落库：
 * 列表页只做 base64 → Int32Array 的搬运（字符串拷贝级别），不做浮点运算。
 *
 * 精度必须保持 0.001°（约 100m）：格子是历史累计的，粗化会让老格子
 * 合并、数字直接跳变，所以入口只有「全量点」一条路径。
 */

type LatLon = readonly [number, number, ...unknown[]];

export const CELL_DEG = 0.001;

/** 经度索引的编码宽度，用来把 (lat, lon) 压成一个可去重的数字 */
const LON_SPAN = 400_000;

/** (latIdx, lonIdx) → 可去重的数字键（与 gridCells 内部一致） */
export function cellKey(latIdx: number, lonIdx: number): number {
  return latIdx * LON_SPAN + lonIdx;
}

/**
 * 全量点 → 去重后的格子对 [latIdx, lonIdx, ...]。
 *
 * 活动内的重复格子对「首次到达」统计没有意义（同一条轨迹里第一次经过
 * 就算新探索了），去重能把 3000 点压到几百个格子，D1 行体积降到 1/10。
 */
export function gridCells(points: readonly LatLon[]): Int32Array {
  const seen = new Set<number>();
  const flat: number[] = [];

  for (const point of points) {
    const latIdx = Math.round(point[0] / CELL_DEG);
    const lonIdx = Math.round(point[1] / CELL_DEG);
    const key = cellKey(latIdx, lonIdx);
    if (seen.has(key)) continue;
    seen.add(key);
    flat.push(latIdx, lonIdx);
  }

  return Int32Array.from(flat);
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 8192;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Int32 对 → base64（小端，浏览器与 Workers 都是小端） */
export function encodeCells(cells: Int32Array): string {
  if (!cells.length) return "";
  return toBase64(new Uint8Array(cells.buffer, cells.byteOffset, cells.byteLength));
}

export function decodeCells(text: string | null | undefined): Int32Array {
  if (!text) return new Int32Array(0);
  try {
    const bytes = fromBase64(text);
    const usable = bytes.byteLength - (bytes.byteLength % 4);
    if (!usable) return new Int32Array(0);
    return new Int32Array(bytes.buffer, bytes.byteOffset, usable >> 2);
  } catch {
    return new Int32Array(0);
  }
}

/** 把格子对还原成 [lat, lon]（探索统计只需要格子集合，不需要顺序） */
export function cellsToLatLon(cells: Int32Array): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < cells.length; i += 2) {
    out.push([cells[i] * CELL_DEG, cells[i + 1] * CELL_DEG]);
  }
  return out;
}
