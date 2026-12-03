/**
 * 分享海报 · 纯前端 Canvas 合成（1080×1920，9:16）。
 *
 * 两套方案：
 * - night：沿用总览页深色 KPI 面板的暖黑底 + 珊瑚光晕；
 * - transparent：不画任何背景，直接导出带 alpha 的 PNG，方便贴到浅色底图/PPT/朋友圈模板上。
 *
 * 渲染函数同时返回每个可拖动块的包围盒（1080 坐标系），
 * 预览层据此做命中测试与拖动，拖完只改 offsets 再重绘，不碰 DOM 布局。
 */

export type PosterTheme = "night" | "transparent";

export type PosterBlockId =
  | "meta"
  | "title"
  | "distance"
  | "sub"
  | "track"
  | "stats"
  | "custom"
  | "footer";

export interface PosterOffset {
  dx: number;
  dy: number;
}

export interface PosterFields {
  meta: boolean;
  title: boolean;
  location: boolean;
  distance: boolean;
  elevation: boolean;
  duration: boolean;
  speed: boolean;
  custom: boolean;
}

export interface PosterConfig {
  theme: PosterTheme;
  /** 全局字号缩放，0.7–1.4 */
  textScale: number;
  /** 轨迹：显示 / 缩放 / 线宽 */
  track: { visible: boolean; scale: number; width: number };
  /** 每块相对默认排版的偏移（海报像素，1080×1920） */
  offsets: Partial<Record<PosterBlockId, PosterOffset>>;
  fields: PosterFields;
  /** 自定义文字（fields.custom 为 true 且非空时才画） */
  customText: string;
  footer: boolean;
}

export interface PosterRect {
  id: PosterBlockId;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PosterRenderResult {
  blocks: PosterRect[];
}

export interface PosterInput {
  title: string;
  sportLabel: string;
  date: string;
  location: string | null;
  distanceKm: number;
  durationLabel: string;
  elevationM: number;
  avgSpeedKmh: number;
  /** 1024 画布上的归一化路线（M/L 指令） */
  routePath: string;
}

export const POSTER_WIDTH = 1080;
export const POSTER_HEIGHT = 1920;

const W = POSTER_WIDTH;
const H = POSTER_HEIGHT;
const PAD = 96;
const CONTENT_W = W - PAD * 2;
const FONT =
  '"Plus Jakarta Sans", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';

export function defaultPosterConfig(): PosterConfig {
  return {
    theme: "night",
    textScale: 1,
    track: { visible: true, scale: 1, width: 7 },
    offsets: {},
    fields: {
      meta: true,
      title: true,
      location: true,
      distance: true,
      elevation: true,
      duration: true,
      speed: true,
      custom: false,
    },
    customText: "",
    footer: true,
  };
}

interface Palette {
  title: string;
  text: string;
  muted: string;
  faint: string;
  accent: string;
  cardFill: string | null;
  cardStroke: string | null;
  rule: string;
  halo: string;
  haloSoft: string;
}

function paletteOf(theme: PosterTheme): Palette {
  if (theme === "transparent") {
    return {
      title: "#23211d",
      text: "rgba(35, 33, 29, 0.88)",
      muted: "rgba(35, 33, 29, 0.56)",
      faint: "rgba(35, 33, 29, 0.38)",
      accent: "#c9603f",
      cardFill: null,
      cardStroke: null,
      rule: "rgba(35, 33, 29, 0.14)",
      halo: "rgba(201, 96, 63, 0.32)",
      haloSoft: "rgba(201, 96, 63, 0.16)",
    };
  }
  return {
    title: "#fbf7f1",
    text: "#f7f2ea",
    muted: "rgba(247, 242, 234, 0.52)",
    faint: "rgba(247, 242, 234, 0.34)",
    accent: "#dd7454",
    cardFill: "rgba(247, 242, 234, 0.04)",
    cardStroke: "rgba(247, 242, 234, 0.08)",
    rule: "rgba(247, 242, 234, 0.1)",
    halo: "rgba(221, 116, 84, 0.55)",
    haloSoft: "rgba(221, 116, 84, 0.22)",
  };
}

function parsePath(path: string): { x: number; y: number }[] {
  const points: { x: number; y: number }[] = [];
  const re = /([-\d.]+)[ ,]([-\d.]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(path)) !== null) {
    const x = Number(m[1]);
    const y = Number(m[2]);
    if (Number.isFinite(x) && Number.isFinite(y)) points.push({ x, y });
  }
  return points;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 按字宽折行，最多 maxLines 行，超出用省略号收尾 */
function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const chars = [...text];
  const lines: string[] = [];
  let line = "";
  for (let i = 0; i < chars.length; i += 1) {
    const next = line + chars[i];
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = chars[i];
      if (lines.length === maxLines) {
        // 还有剩余字符：把最后一行压到能放下省略号为止
        let rest = line + chars.slice(i + 1).join("");
        while (rest && ctx.measureText(`${rest}…`).width > maxWidth) rest = rest.slice(0, -1);
        lines[maxLines - 1] = `${rest || lines[maxLines - 1]}…`;
        return lines;
      }
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** 字体只等一次：拖动时每帧都会重绘，重复 await document.fonts.ready 只会拖慢手感 */
let fontsReady: Promise<void> | null = null;

function ensureFonts(): Promise<void> {
  if (!fontsReady) {
    fontsReady = (async () => {
      try {
        await document.fonts.load(`700 100px "Plus Jakarta Sans"`);
        await document.fonts.ready;
      } catch {
        /* 字体没加载也不影响出图，退回系统字体 */
      }
    })();
  }
  return fontsReady;
}

export async function renderPoster(
  canvas: HTMLCanvasElement,
  input: PosterInput,
  config: PosterConfig = defaultPosterConfig()
): Promise<PosterRenderResult> {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器不支持 canvas");

  canvas.width = W;
  canvas.height = H;

  await ensureFonts();

  const scale = config.textScale;
  const palette = paletteOf(config.theme);
  const blocks: PosterRect[] = [];
  const offsetOf = (id: PosterBlockId) => config.offsets[id] ?? { dx: 0, dy: 0 };
  const font = (size: number, weight = 600) =>
    `${weight} ${Math.round(size * scale * 10) / 10}px ${FONT}`;

  ctx.clearRect(0, 0, W, H);

  // ---------- 背景 ----------
  if (config.theme === "night") {
    ctx.fillStyle = "#262320";
    ctx.fillRect(0, 0, W, H);

    const glow = ctx.createRadialGradient(W * 0.86, 150, 0, W * 0.86, 150, 720);
    glow.addColorStop(0, "rgba(221, 116, 84, 0.32)");
    glow.addColorStop(0.42, "rgba(221, 116, 84, 0.1)");
    glow.addColorStop(1, "rgba(221, 116, 84, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, 1000);
  }

  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  // ---------- 自上而下排版（隐藏的块不占位，其余块自动上移） ----------
  let cursor = 150;

  // 顶部：运动类型 + 日期
  if (config.fields.meta) {
    const offset = offsetOf("meta");
    const text = `${input.sportLabel} · ${input.date}`;
    ctx.font = font(26);
    const width = ctx.measureText(text).width;
    const y = cursor + offset.dy;

    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(PAD + 5 + offset.dx, y - 9, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = palette.muted;
    ctx.fillText(text, PAD + 24 + offset.dx, y);

    blocks.push({
      id: "meta",
      x: PAD + offset.dx,
      y: y - 30,
      w: width + 34,
      h: 38,
    });
    cursor += 76;
  }

  // 标题（最多两行）
  if (config.fields.title) {
    const offset = offsetOf("title");
    const size = 62;
    const lineHeight = size * 1.2 * scale;
    ctx.font = font(size);
    const lines = wrapText(ctx, input.title, CONTENT_W, 2);
    const top = cursor + offset.dy;

    ctx.fillStyle = palette.title;
    lines.forEach((line, index) => {
      ctx.fillText(line, PAD + offset.dx, top + lineHeight * (index + 0.82));
    });

    blocks.push({
      id: "title",
      x: PAD + offset.dx,
      y: top,
      w: CONTENT_W,
      h: lineHeight * lines.length + 6,
    });
    cursor += lineHeight * lines.length + 22;
  }

  // 主数字：里程
  if (config.fields.distance) {
    const offset = offsetOf("distance");
    const size = 168;
    const value = input.distanceKm.toLocaleString("en-US", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
    const baseline = cursor + size * scale * 0.78 + offset.dy;

    ctx.fillStyle = palette.title;
    ctx.font = font(size, 700);
    const width = ctx.measureText(value).width;
    ctx.fillText(value, PAD - 6 + offset.dx, baseline);

    ctx.fillStyle = palette.faint;
    ctx.font = font(44, 500);
    ctx.fillText("km", PAD + width + 12 + offset.dx, baseline);

    blocks.push({
      id: "distance",
      x: PAD - 6 + offset.dx,
      y: baseline - size * scale * 0.82,
      w: width + 70,
      h: size * scale * 0.95,
    });
    cursor += size * scale * 0.92;
  }

  // 副行：地点
  const subtitle = config.fields.location ? (input.location ?? "").trim() : "";
  if (subtitle) {
    const offset = offsetOf("sub");
    const y = cursor + 32 + offset.dy;
    ctx.font = font(26, 500);
    ctx.fillStyle = palette.muted;
    ctx.fillText(subtitle, PAD + offset.dx, y);
    blocks.push({
      id: "sub",
      x: PAD + offset.dx,
      y: y - 30,
      w: Math.min(CONTENT_W, ctx.measureText(subtitle).width + 6),
      h: 38,
    });
    cursor += 56;
  }

  // ---------- 轨迹 ----------
  const stats = [
    config.fields.duration ? { label: "移动时间", value: input.durationLabel } : null,
    config.fields.elevation
      ? { label: "累计爬升", value: `${Math.round(input.elevationM)} m` }
      : null,
    config.fields.speed
      ? { label: "平均速度", value: `${input.avgSpeedKmh.toFixed(1)} km/h` }
      : null,
  ].filter((item): item is { label: string; value: string } => item !== null);

  const statsTop = 1530;
  const footerBaseline = H - 96;
  const trackBottom = stats.length ? statsTop - 44 : footerBaseline - 96;
  const trackTop = cursor + 34;

  if (config.track.visible && config.track.width > 0) {
    const offset = offsetOf("track");
    const boxX = PAD + offset.dx;
    const boxY = trackTop + offset.dy;
    const boxW = CONTENT_W;
    const boxH = Math.max(240, trackBottom - trackTop);

    if (palette.cardFill && palette.cardStroke) {
      ctx.save();
      roundRect(ctx, boxX, boxY, boxW, boxH, 44);
      ctx.fillStyle = palette.cardFill;
      ctx.fill();
      ctx.strokeStyle = palette.cardStroke;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    const points = parsePath(input.routePath);
    if (points.length > 1) {
      const xs = points.map((p) => p.x);
      const ys = points.map((p) => p.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      const inner = 64;
      const fit = Math.min(
        (boxW - inner * 2) / Math.max(1, maxX - minX),
        (boxH - inner * 2) / Math.max(1, maxY - minY)
      );
      // 轨迹缩放以盒子中心为锚点，用户调大时不会顶出画布
      const zoom = Math.max(0.4, Math.min(2.2, config.track.scale));
      const used = fit * zoom;
      const offsetX = boxX + (boxW - (maxX - minX) * used) / 2;
      const offsetY = boxY + (boxH - (maxY - minY) * used) / 2;

      const strokePath = () => {
        ctx.beginPath();
        points.forEach((p, index) => {
          const x = offsetX + (p.x - minX) * used;
          const y = offsetY + (p.y - minY) * used;
          if (index === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
      };

      const width = Math.max(1.5, config.track.width);
      ctx.save();
      ctx.lineJoin = "round";
      ctx.lineCap = "round";

      strokePath();
      ctx.strokeStyle = palette.haloSoft;
      ctx.lineWidth = width * 2.4;
      ctx.stroke();

      strokePath();
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = width;
      ctx.shadowColor = palette.halo;
      ctx.shadowBlur = width * 3.6;
      ctx.stroke();
      ctx.restore();
    }

    blocks.push({ id: "track", x: boxX, y: boxY, w: boxW, h: boxH });
  }

  // ---------- 底部统计 ----------
  if (stats.length) {
    const offset = offsetOf("stats");

    ctx.strokeStyle = palette.rule;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(PAD + offset.dx, statsTop - 62 + offset.dy);
    ctx.lineTo(W - PAD + offset.dx, statsTop - 62 + offset.dy);
    ctx.stroke();

    const colW = CONTENT_W / stats.length;
    stats.forEach((stat, index) => {
      const x = PAD + colW * index + offset.dx;
      ctx.fillStyle = palette.faint;
      ctx.font = font(22);
      ctx.fillText(stat.label, x, statsTop + offset.dy);

      ctx.fillStyle = palette.text;
      ctx.font = font(46);
      ctx.fillText(stat.value, x, statsTop + 58 * scale + offset.dy);
    });

    blocks.push({
      id: "stats",
      x: PAD + offset.dx,
      y: statsTop - 78 + offset.dy,
      w: CONTENT_W,
      h: 150 * Math.max(1, scale * 0.9),
    });
  }

  // ---------- 自定义文字 ----------
  const custom = config.fields.custom ? config.customText.trim() : "";
  if (custom) {
    const offset = offsetOf("custom");
    const lineHeight = 38 * scale;
    const y = (stats.length ? statsTop + 150 : footerBaseline - 120) + offset.dy;
    ctx.font = font(32, 500);
    ctx.fillStyle = palette.text;
    const lines = wrapText(ctx, custom, CONTENT_W, 3);
    lines.forEach((line, index) => {
      ctx.fillText(line, PAD + offset.dx, y + index * lineHeight);
    });
    blocks.push({
      id: "custom",
      x: PAD + offset.dx,
      y: y - 34,
      w: CONTENT_W,
      h: lineHeight * lines.length + 8,
    });
  }

  // ---------- 页脚（只留品牌名，不再有「仍在路上」） ----------
  if (config.footer) {
    const offset = offsetOf("footer");
    ctx.fillStyle = palette.faint;
    ctx.font = font(24);
    ctx.fillText("TRACK", PAD + offset.dx, footerBaseline + offset.dy);
    blocks.push({
      id: "footer",
      x: PAD + offset.dx,
      y: footerBaseline - 30 + offset.dy,
      w: 160,
      h: 44,
    });
  }

  return { blocks };
}

export function downloadPoster(canvas: HTMLCanvasElement, filename: string) {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }, "image/png");
}
