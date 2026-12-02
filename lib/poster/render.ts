/**
 * 海报模板 A（深色主视觉）· 纯前端 Canvas 合成。
 * 尺寸 1080×1920（9:16），直接 toBlob 下载，不经过服务端。
 */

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

const W = 1080;
const H = 1920;
const PAD = 96;
const CREAM = "#f7f2ea";
const MUTED = "rgba(247, 242, 234, 0.52)";
const FAINT = "rgba(247, 242, 234, 0.34)";
const ACCENT = "#dd7454";
const BG = "#262320";

const FONT = '"Plus Jakarta Sans", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';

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

export async function renderPoster(canvas: HTMLCanvasElement, input: PosterInput): Promise<void> {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器不支持 canvas");

  canvas.width = W;
  canvas.height = H;

  try {
    await document.fonts.load(`700 100px "Plus Jakarta Sans"`);
    await document.fonts.ready;
  } catch {
    /* 字体没加载也不影响出图，退回系统字体 */
  }

  // 背景
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  // 右上角珊瑚光晕
  const glow = ctx.createRadialGradient(W * 0.86, 150, 0, W * 0.86, 150, 720);
  glow.addColorStop(0, "rgba(221, 116, 84, 0.32)");
  glow.addColorStop(0.42, "rgba(221, 116, 84, 0.1)");
  glow.addColorStop(1, "rgba(221, 116, 84, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 1000);

  ctx.textBaseline = "alphabetic";

  // 顶部：运动类型 + 日期
  ctx.fillStyle = ACCENT;
  ctx.beginPath();
  ctx.arc(PAD + 5, 148, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = MUTED;
  ctx.font = `600 26px ${FONT}`;
  ctx.fillText(`${input.sportLabel} · ${input.date}`, PAD + 24, 157);

  // 标题
  ctx.fillStyle = CREAM;
  ctx.font = `600 62px ${FONT}`;
  ctx.fillText(input.title.slice(0, 14), PAD, 268);

  // 主数字
  const distance = input.distanceKm.toLocaleString("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  ctx.fillStyle = "#fbf7f1";
  ctx.font = `700 168px ${FONT}`;
  ctx.fillText(distance, PAD - 6, 430);

  const distanceWidth = ctx.measureText(distance).width;
  ctx.fillStyle = FAINT;
  ctx.font = `500 44px ${FONT}`;
  ctx.fillText("km", PAD + distanceWidth + 12, 430);

  // 副行
  ctx.fillStyle = MUTED;
  ctx.font = `500 26px ${FONT}`;
  const subtitle = [input.location, `爬升 ${Math.round(input.elevationM)} m`]
    .filter(Boolean)
    .join(" · ");
  ctx.fillText(subtitle, PAD, 486);

  // 路线卡片
  const boxX = PAD;
  const boxY = 560;
  const boxW = W - PAD * 2;
  const boxH = 910;

  ctx.save();
  roundRect(ctx, boxX, boxY, boxW, boxH, 44);
  ctx.fillStyle = "rgba(247, 242, 234, 0.04)";
  ctx.fill();
  ctx.strokeStyle = "rgba(247, 242, 234, 0.08)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  const points = parsePath(input.routePath);
  if (points.length > 1) {
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const inner = 72;
    const scale = Math.min(
      (boxW - inner * 2) / Math.max(1, maxX - minX),
      (boxH - inner * 2) / Math.max(1, maxY - minY)
    );
    const offsetX = boxX + (boxW - (maxX - minX) * scale) / 2;
    const offsetY = boxY + (boxH - (maxY - minY) * scale) / 2;

    const drawRoute = (width: number, color: string, blur: number) => {
      ctx.save();
      ctx.beginPath();
      points.forEach((p, i) => {
        const x = offsetX + (p.x - minX) * scale;
        const y = offsetY + (p.y - minY) * scale;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      if (blur > 0) {
        ctx.shadowColor = "rgba(221, 116, 84, 0.55)";
        ctx.shadowBlur = blur;
      }
      ctx.stroke();
      ctx.restore();
    };

    drawRoute(16, "rgba(221, 116, 84, 0.22)", 0);
    drawRoute(7, ACCENT, 26);
  }

  // 三个统计
  const stats = [
    { label: "移动时间", value: input.durationLabel },
    { label: "累计爬升", value: `${Math.round(input.elevationM)} m` },
    { label: "平均速度", value: `${input.avgSpeedKmh.toFixed(1)} km/h` },
  ];
  const statY = 1610;
  const colW = (W - PAD * 2) / 3;

  stats.forEach((stat, i) => {
    const x = PAD + colW * i;
    ctx.fillStyle = FAINT;
    ctx.font = `600 22px ${FONT}`;
    ctx.fillText(stat.label, x, statY);

    ctx.fillStyle = CREAM;
    ctx.font = `600 46px ${FONT}`;
    ctx.fillText(stat.value, x, statY + 58);
  });

  // 分隔线
  ctx.strokeStyle = "rgba(247, 242, 234, 0.1)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PAD, 1545);
  ctx.lineTo(W - PAD, 1545);
  ctx.stroke();

  // 页脚
  ctx.fillStyle = FAINT;
  ctx.font = `600 24px ${FONT}`;
  ctx.fillText("TRACK", PAD, H - 96);
  ctx.textAlign = "right";
  ctx.fillText("仍在路上", W - PAD, H - 96);
  ctx.textAlign = "left";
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
