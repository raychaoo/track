/**
 * 最小 ZIP 打包器（store / 不压缩）——**在浏览器里跑**。
 *
 * 为什么放在前端：Cloudflare 免费套餐 10ms CPU/请求，而 store 模式 zip 的 CRC32
 * 要把每条 GPX 逐字节跑一遍（82 条约 25MB，纯 JS 几十上百毫秒），在 Worker 里必然
 * Error 1102。批量导出改为浏览器逐条取回 GPX 后用这里打包，Worker 只做流式转发。
 *
 * ZIP 的 store 模式就是「拼头部 + 原样字节」，一百来行足够，零依赖；
 * 文件名用 UTF-8 并置通用标志位 11（0x0800），中文名解压不会乱码。
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let value = i;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[i] = value >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export interface ZipEntry {
  /** 解压后的文件名（可含目录） */
  name: string;
  data: Uint8Array;
}

const FLAG_UTF8 = 0x0800;
const METHOD_STORE = 0;
const VERSION = 20;

class Writer {
  offset = 0;
  constructor(private readonly view: DataView) {}
  u16(value: number) {
    this.view.setUint16(this.offset, value, true);
    this.offset += 2;
  }
  u32(value: number) {
    this.view.setUint32(this.offset, value >>> 0, true);
    this.offset += 4;
  }
  bytes(data: Uint8Array) {
    new Uint8Array(this.view.buffer, this.offset, data.length).set(data);
    this.offset += data.length;
  }
}

function dosDateTime(date: Date): { time: number; date: number } {
  return {
    time:
      ((date.getHours() & 0x1f) << 11) |
      ((date.getMinutes() & 0x3f) << 5) |
      (Math.floor(date.getSeconds() / 2) & 0x1f),
    date:
      (((date.getFullYear() - 1980) & 0x7f) << 9) |
      (((date.getMonth() + 1) & 0x0f) << 5) |
      (date.getDate() & 0x1f),
  };
}

export function createZip(entries: ZipEntry[]): ArrayBuffer {
  const encoder = new TextEncoder();
  const stamp = dosDateTime(new Date());
  const prepared = entries.map((entry) => {
    const nameBytes = encoder.encode(entry.name);
    return {
      nameBytes,
      data: entry.data,
      crc: crc32(entry.data),
      offset: 0,
    };
  });

  const localSize = prepared.reduce(
    (sum, entry) => sum + 30 + entry.nameBytes.length + entry.data.length,
    0
  );
  const centralSize = prepared.reduce((sum, entry) => sum + 46 + entry.nameBytes.length, 0);
  const buffer = new ArrayBuffer(localSize + centralSize + 22);
  const writer = new Writer(new DataView(buffer));

  // ---- 本地文件头 + 数据 ----
  for (const entry of prepared) {
    entry.offset = writer.offset;
    writer.u32(0x04034b50); // local file header
    writer.u16(VERSION);
    writer.u16(FLAG_UTF8);
    writer.u16(METHOD_STORE);
    writer.u16(stamp.time);
    writer.u16(stamp.date);
    writer.u32(entry.crc);
    writer.u32(entry.data.length);
    writer.u32(entry.data.length);
    writer.u16(entry.nameBytes.length);
    writer.u16(0); // extra
    writer.bytes(entry.nameBytes);
    writer.bytes(entry.data);
  }

  // ---- 中央目录 ----
  const centralStart = writer.offset;
  for (const entry of prepared) {
    writer.u32(0x02014b50); // central directory header
    writer.u16(VERSION); // version made by
    writer.u16(VERSION); // version needed
    writer.u16(FLAG_UTF8);
    writer.u16(METHOD_STORE);
    writer.u16(stamp.time);
    writer.u16(stamp.date);
    writer.u32(entry.crc);
    writer.u32(entry.data.length);
    writer.u32(entry.data.length);
    writer.u16(entry.nameBytes.length);
    writer.u16(0); // extra
    writer.u16(0); // comment
    writer.u16(0); // disk start
    writer.u16(0); // internal attrs
    writer.u32(0); // external attrs
    writer.u32(entry.offset);
    writer.bytes(entry.nameBytes);
  }

  // ---- 目录结束 ----
  writer.u32(0x06054b50);
  writer.u16(0); // disk
  writer.u16(0); // central dir disk
  writer.u16(prepared.length);
  writer.u16(prepared.length);
  writer.u32(writer.offset - centralStart);
  writer.u32(centralStart);
  writer.u16(0); // comment length

  return buffer;
}
