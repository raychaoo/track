"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ImageDown,
  Loader2,
  Move,
  RotateCcw,
  X,
} from "lucide-react";
import { ModalShell } from "@/components/ui/modal-shell";
import { Button } from "@/components/ui/button";
import {
  defaultPosterConfig,
  downloadPoster,
  renderPoster,
  POSTER_HEIGHT,
  POSTER_WIDTH,
  type PosterBlockId,
  type PosterConfig,
  type PosterInput,
  type PosterRect,
  type PosterTheme,
} from "@/lib/poster/render";
import { cn } from "@/lib/utils";

const BLOCK_LABEL: Record<PosterBlockId, string> = {
  meta: "运动类型 / 日期",
  title: "标题",
  distance: "里程数字",
  sub: "地点",
  track: "轨迹",
  stats: "底部统计",
  custom: "自定义文字",
  footer: "页脚",
};

const FIELD_LABEL: { key: keyof PosterConfig["fields"]; label: string }[] = [
  { key: "title", label: "标题" },
  { key: "meta", label: "类型 · 日期" },
  { key: "location", label: "地点" },
  { key: "distance", label: "里程" },
  { key: "elevation", label: "爬升" },
  { key: "duration", label: "移动时间" },
  { key: "speed", label: "均速" },
  { key: "custom", label: "自定义文字" },
];

interface DragState {
  id: PosterBlockId;
  pointerX: number;
  pointerY: number;
  originDx: number;
  originDy: number;
  offsets: Partial<Record<PosterBlockId, { dx: number; dy: number }>>;
}

export function PosterDialog({ input, slug }: { input: PosterInput; slug: string }) {
  const [open, setOpen] = useState(false);
  const [config, setConfig] = useState<PosterConfig>(defaultPosterConfig);
  const [blocks, setBlocks] = useState<PosterRect[]>([]);
  const [selected, setSelected] = useState<PosterBlockId>("title");
  const [ready, setReady] = useState(false);
  const [dragging, setDragging] = useState<PosterBlockId | null>(null);
  const [touched, setTouched] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sequenceRef = useRef(0);
  const dragRef = useRef<DragState | null>(null);
  const configRef = useRef(config);
  configRef.current = config;

  // 每次配置变化都重绘一次；用序号丢弃过期结果（字体加载是异步的）
  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    setReady(false);
    const seq = ++sequenceRef.current;
    renderPoster(canvas, input, config)
      .then((result) => {
        if (seq !== sequenceRef.current) return;
        setBlocks(result.blocks);
        setReady(true);
      })
      .catch(() => {
        if (seq === sequenceRef.current) setReady(true);
      });
  }, [open, input, config]);

  const update = useCallback((patch: Partial<PosterConfig>) => {
    setConfig((current) => ({ ...current, ...patch }));
  }, []);

  const setField = useCallback((key: keyof PosterConfig["fields"], value: boolean) => {
    setConfig((current) => ({ ...current, fields: { ...current.fields, [key]: value } }));
  }, []);

  const moveBlock = useCallback(
    (id: PosterBlockId, dx: number, dy: number) => {
      setConfig((current) => {
        const origin = current.offsets[id] ?? { dx: 0, dy: 0 };
        return {
          ...current,
          offsets: { ...current.offsets, [id]: { dx: origin.dx + dx, dy: origin.dy + dy } },
        };
      });
      setTouched(true);
    },
    []
  );

  const resetOffsets = useCallback(() => {
    setConfig((current) => ({ ...current, offsets: {} }));
    setSelected("title");
    setTouched(false);
  }, []);

  /** 指针坐标 → 1080×1920 海报坐标 */
  function toPoster(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * POSTER_WIDTH,
      y: ((event.clientY - rect.top) / rect.height) * POSTER_HEIGHT,
    };
  }

  function onPointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!ready || !canvasRef.current) return;
    const point = toPoster(event);
    // 后画的块在上层，命中测试要从后往前找
    const hit = [...blocks].reverse().find(
      (block) =>
        point.x >= block.x &&
        point.x <= block.x + block.w &&
        point.y >= block.y &&
        point.y <= block.y + block.h
    );
    if (!hit) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    const origin = configRef.current.offsets[hit.id] ?? { dx: 0, dy: 0 };
    dragRef.current = {
      id: hit.id,
      pointerX: point.x,
      pointerY: point.y,
      originDx: origin.dx,
      originDy: origin.dy,
      offsets: { ...configRef.current.offsets },
    };
    setSelected(hit.id);
    setDragging(hit.id);
    setTouched(true);
  }

  function onPointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    const drag = dragRef.current;
    const canvas = canvasRef.current;
    if (!drag || !canvas) return;
    const point = toPoster(event);
    const next = {
      ...drag.offsets,
      [drag.id]: {
        dx: Math.round(drag.originDx + (point.x - drag.pointerX)),
        dy: Math.round(drag.originDy + (point.y - drag.pointerY)),
      },
    };
    drag.offsets = next;
    // 拖动过程直接重绘，不走 state，避免每帧都触发整棵组件树
    void renderPoster(canvas, input, { ...configRef.current, offsets: next }).then((result) => {
      if (dragRef.current === drag) setBlocks(result.blocks);
    });
  }

  function endDrag(event: React.PointerEvent<HTMLCanvasElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
    setDragging(null);
    setConfig((current) => ({ ...current, offsets: drag.offsets }));
  }

  const selectedRect = blocks.find((block) => block.id === selected);
  // 选中的块被隐藏 / 还没画出来时，微调对象退回到第一个可拖动块
  const activeBlock = blocks.some((block) => block.id === selected)
    ? selected
    : (blocks[0]?.id ?? selected);

  return (
    <>
      <Button variant="outline" className="rounded-full" onClick={() => setOpen(true)}>
        <ImageDown className="mr-1.5 size-3.5" />
        生成海报
      </Button>

      <ModalShell
        open={open}
        onClose={() => setOpen(false)}
        label="分享海报"
        showClose={false}
        panelClassName="flex max-h-[calc(100dvh-24px)] max-w-[1040px] flex-col overflow-hidden rounded-3xl border border-border/80 bg-card shadow-[var(--shadow-float)]"
      >
        <header className="flex items-start justify-between gap-3 border-b border-border/70 px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold tracking-[-0.01em]">分享海报</h2>
            <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
              1080×1920 · 前端实时合成 · 在预览里直接拖动元素调整位置
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="关闭"
            className="grid size-8 flex-none place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain lg:flex-row">
          {/* 预览 */}
          <div className="flex min-w-0 flex-1 items-start justify-center p-3 sm:p-4">
            {/* 预览高度跟着视口走：面板上下固定头/脚后，剩余空间刚好放得下整张 9:16 */}
            <div className="w-full max-w-[min(420px,calc((100dvh-232px)*0.5625))] max-sm:max-w-[248px]">
              <div
                className={cn(
                  "relative overflow-hidden rounded-2xl border border-border/70 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.45)]",
                  config.theme === "transparent" ? "checker-bg" : "bg-[#262320]"
                )}
                style={{ aspectRatio: "9 / 16" }}
              >
                <canvas
                  ref={canvasRef}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  aria-label="海报预览，可拖动元素调整位置"
                  className={cn(
                    "absolute inset-0 h-full w-full touch-none select-none",
                    dragging ? "cursor-grabbing" : "cursor-move"
                  )}
                />

                {selectedRect && touched ? (
                  <div
                    aria-hidden="true"
                    className={cn(
                      "pointer-events-none absolute rounded-md border border-dashed transition-colors",
                      dragging ? "border-brand bg-brand/10" : "border-brand/60"
                    )}
                    style={{
                      left: `${(selectedRect.x / POSTER_WIDTH) * 100}%`,
                      top: `${(selectedRect.y / POSTER_HEIGHT) * 100}%`,
                      width: `${(selectedRect.w / POSTER_WIDTH) * 100}%`,
                      height: `${(selectedRect.h / POSTER_HEIGHT) * 100}%`,
                    }}
                  />
                ) : null}

                {!ready ? (
                  <div className="absolute inset-0 grid place-items-center bg-card/40 backdrop-blur-[1px]">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card px-2.5 py-1 text-[10px] font-semibold text-muted-foreground">
                      <Loader2 className="size-3 animate-spin" /> 合成中
                    </span>
                  </div>
                ) : null}
              </div>

              <div className="mt-2 flex items-center justify-center gap-1.5 text-[10px] text-muted-foreground">
                <Move className="size-3" aria-hidden="true" />
                {touched
                  ? `正在调整：${BLOCK_LABEL[selected]}`
                  : "拖动画面里的任意元素，松手即生效"}
              </div>
            </div>
          </div>

          {/* 控制面板 */}
          <div className="w-full flex-none border-t border-border/70 px-4 py-3.5 sm:px-5 lg:w-[324px] lg:border-t-0 lg:border-l">
            <Section title="配色方案">
              <div className="grid grid-cols-2 gap-2">
                <ThemeOption
                  active={config.theme === "night"}
                  onClick={() => update({ theme: "night" })}
                  label="深色主视觉"
                  hint="暖黑底 + 光晕"
                  className="bg-[#262320] text-[#f7f2ea]"
                />
                <ThemeOption
                  active={config.theme === "transparent"}
                  onClick={() => update({ theme: "transparent" })}
                  label="透明背景"
                  hint="PNG 带 alpha"
                  className="checker-bg text-[#23211d]"
                />
              </div>
            </Section>

            <Section
              title="显示内容"
              action={
                <button
                  type="button"
                  onClick={() => {
                    const allOn = FIELD_LABEL.filter((field) => field.key !== "custom").every(
                      (field) => config.fields[field.key]
                    );
                    setConfig((current) => ({
                      ...current,
                      fields: FIELD_LABEL.filter((field) => field.key !== "custom").reduce(
                        (acc, field) => ({ ...acc, [field.key]: !allOn }),
                        { ...current.fields }
                      ),
                    }));
                  }}
                  className="text-[10px] font-semibold text-brand-ink transition-opacity hover:opacity-75"
                >
                  {FIELD_LABEL.filter((field) => field.key !== "custom").every(
                    (field) => config.fields[field.key]
                  )
                    ? "全部隐藏"
                    : "全部显示"}
                </button>
              }
            >
              <div className="flex flex-wrap gap-1.5">
                {FIELD_LABEL.map((field) => {
                  const on = config.fields[field.key];
                  return (
                    <button
                      key={field.key}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setField(field.key, !on)}
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition-colors",
                        on
                          ? "border-brand/45 bg-[var(--brand-soft)] text-brand-ink"
                          : "border-border/70 bg-secondary/50 text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {field.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  aria-pressed={config.footer}
                  onClick={() => update({ footer: !config.footer })}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition-colors",
                    config.footer
                      ? "border-brand/45 bg-[var(--brand-soft)] text-brand-ink"
                      : "border-border/70 bg-secondary/50 text-muted-foreground hover:text-foreground"
                  )}
                >
                  页脚 TRACK
                </button>
              </div>
            </Section>

            <Section title="轨迹">
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-[11px] font-semibold">
                  <input
                    type="checkbox"
                    checked={config.track.visible}
                    onChange={(event) =>
                      update({ track: { ...config.track, visible: event.target.checked } })
                    }
                    className="size-3.5 accent-[var(--brand)]"
                  />
                  显示轨迹
                </label>
                <span className="text-[10px] tabular-nums text-muted-foreground">
                  {config.track.visible ? `${Math.round(config.track.scale * 100)}%` : "已隐藏"}
                </span>
              </div>

              <Slider
                label="轨迹缩放"
                min={0.5}
                max={1.8}
                step={0.05}
                value={config.track.scale}
                disabled={!config.track.visible}
                onChange={(value) => update({ track: { ...config.track, scale: value } })}
              />
              <Slider
                label="线条粗细"
                min={2}
                max={18}
                step={0.5}
                value={config.track.width}
                disabled={!config.track.visible}
                onChange={(value) => update({ track: { ...config.track, width: value } })}
              />
            </Section>

            <Section title="文字">
              <Slider
                label="字号"
                min={0.75}
                max={1.35}
                step={0.01}
                value={config.textScale}
                display={`${Math.round(config.textScale * 100)}%`}
                onChange={(value) => update({ textScale: value })}
              />

              {config.fields.custom ? (
                <div className="mt-2">
                  <label
                    htmlFor="poster-custom-text"
                    className="mb-1 block text-[10px] font-medium text-muted-foreground"
                  >
                    自定义文字
                  </label>
                  <textarea
                    id="poster-custom-text"
                    value={config.customText}
                    onChange={(event) => update({ customText: event.target.value })}
                    rows={2}
                    maxLength={80}
                    placeholder="写一句自己的话，出现在统计下方"
                    className="w-full resize-none rounded-xl border border-border/80 bg-secondary/40 px-2.5 py-2 text-[11.5px] leading-relaxed outline-none transition-colors focus:border-brand/50 focus:bg-card focus:ring-2 focus:ring-ring/25"
                  />
                </div>
              ) : null}
            </Section>

            <Section
              title="位置微调"
              action={
                <button
                  type="button"
                  onClick={resetOffsets}
                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-muted-foreground transition-colors hover:text-foreground"
                >
                  <RotateCcw className="size-3" aria-hidden="true" /> 重置
                </button>
              }
            >
              <div className="flex items-center gap-2">
                <select
                  value={activeBlock}
                  onChange={(event) => setSelected(event.target.value as PosterBlockId)}
                  aria-label="选择要微调的元素"
                  className="w-[104px] flex-none rounded-lg border border-border/70 bg-secondary/40 px-1.5 py-1 text-[10.5px] text-foreground outline-none transition-colors focus:border-brand/50"
                >
                  {(blocks.length ? blocks.map((block) => block.id) : [activeBlock]).map((id) => (
                    <option key={id} value={id}>
                      {BLOCK_LABEL[id]}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-4 gap-1">
                  <NudgeButton label="左移" onClick={() => moveBlock(activeBlock, -8, 0)}>
                    <ArrowLeft className="size-3.5" />
                  </NudgeButton>
                  <NudgeButton label="上移" onClick={() => moveBlock(activeBlock, 0, -8)}>
                    <ArrowUp className="size-3.5" />
                  </NudgeButton>
                  <NudgeButton label="下移" onClick={() => moveBlock(activeBlock, 0, 8)}>
                    <ArrowDown className="size-3.5" />
                  </NudgeButton>
                  <NudgeButton label="右移" onClick={() => moveBlock(activeBlock, 8, 0)}>
                    <ArrowRight className="size-3.5" />
                  </NudgeButton>
                </div>
              </div>
            </Section>
          </div>
        </div>

        <footer className="flex items-center gap-2 border-t border-border/70 px-4 py-3 sm:px-5">
          <p className="hidden min-w-0 flex-1 text-[10px] leading-snug text-muted-foreground sm:block">
            {config.theme === "transparent"
              ? "透明方案不画任何背景，导出即带 alpha，可直接叠到浅色底图上。"
              : "深色方案沿用总览页的暖黑 + 珊瑚光晕，适合朋友圈 / 小红书。"}
          </p>
          <Button
            className="h-9 rounded-full px-4 text-[12px] font-semibold"
            disabled={!ready}
            onClick={() => {
              if (canvasRef.current) {
                downloadPoster(
                  canvasRef.current,
                  `track-${slug}-${config.theme}.png`
                );
              }
            }}
          >
            {ready ? "下载 PNG" : "生成中…"}
          </Button>
        </footer>
      </ModalShell>
    </>
  );
}

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="border-b border-border/50 py-3 first:pt-0 last:border-b-0 last:pb-0">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function ThemeOption({
  active,
  onClick,
  label,
  hint,
  className,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  hint: string;
  className: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "relative overflow-hidden rounded-xl border-2 px-2.5 py-2 text-left transition-all",
        active ? "border-brand shadow-[0_6px_16px_-10px_rgba(221,116,84,0.9)]" : "border-border/60 hover:border-brand/40",
        className
      )}
    >
      <span className="block text-[11px] font-semibold">{label}</span>
      <span className="mt-0.5 block text-[9px] opacity-70">{hint}</span>
    </button>
  );
}

function Slider({
  label,
  min,
  max,
  step,
  value,
  display,
  disabled,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  display?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <label
      className={cn(
        "mt-2.5 flex items-center gap-2.5 text-[10.5px]",
        disabled && "opacity-45"
      )}
    >
      <span className="w-[52px] flex-none text-muted-foreground">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-1.5 min-w-0 flex-1 cursor-pointer accent-[var(--brand)] disabled:cursor-not-allowed"
      />
      <span className="w-[38px] flex-none text-right tabular-nums text-muted-foreground">
        {display ?? `${Math.round(value * 100) / 100}`}
      </span>
    </label>
  );
}

function NudgeButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="grid size-7 place-items-center rounded-lg border border-border/70 bg-secondary/50 text-muted-foreground transition-colors hover:border-brand/40 hover:text-brand-ink"
    >
      {children}
    </button>
  );
}
