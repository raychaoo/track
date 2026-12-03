"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Loader2,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { isAllowedImage } from "@/lib/photos/allowed";
import type { Photo } from "@/lib/types";
import { cn } from "@/lib/utils";

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

interface Props {
  slug: string;
  photos: Photo[];
  admin: boolean;
  title: string;
}

/** 详情页「活动瞬间」：所有人可看/放大，站主可上传与删除 */
export function ActivityPhotos({ slug, photos, admin, title }: Props) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState(photos);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => setItems(photos), [photos]);

  useEffect(() => {
    if (active !== null && active >= items.length) setActive(null);
  }, [active, items.length]);

  useEffect(() => {
    if (active === null) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [active]);

  const close = useCallback(() => setActive(null), []);

  useEffect(() => {
    if (active === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      if (event.key === "ArrowLeft") {
        setActive((index) =>
          index === null ? index : (index - 1 + items.length) % items.length
        );
      }
      if (event.key === "ArrowRight") {
        setActive((index) => (index === null ? index : (index + 1) % items.length));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, items.length, close]);

  async function uploadFiles(list: FileList | File[] | null) {
    if (!admin || !list) return;
    const files = Array.from(list).filter((file) => isAllowedImage(file.type));
    if (!files.length) {
      setError("只支持 PNG / JPG / WebP / GIF 图片");
      return;
    }

    setUploading(true);
    setError(null);
    let succeeded = 0;
    let lastError: string | null = null;

    for (const file of files) {
      if (file.size > MAX_PHOTO_BYTES) {
        lastError = `${file.name} 超过 8MB`;
        continue;
      }
      const form = new FormData();
      form.set("photo", file);
      try {
        const res = await fetch(`/api/tracks/${slug}/photos`, {
          method: "POST",
          body: form,
        });
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          lastError = json.error ?? "上传失败";
          continue;
        }
        succeeded += 1;
      } catch {
        lastError = "网络错误，请重试";
      }
    }

    setUploading(false);
    if (lastError) setError(lastError);
    if (succeeded) router.refresh();
  }

  async function removePhoto(id: string) {
    if (!admin || deletingId) return;
    if (!window.confirm("删除这张照片？此操作不可撤销。")) return;

    setDeletingId(id);
    setError(null);
    try {
      const res = await fetch(`/api/photos/${id}`, { method: "DELETE" });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "删除失败");
        return;
      }
      setItems((prev) => prev.filter((photo) => photo.id !== id));
      setActive(null);
      router.refresh();
    } catch {
      setError("网络错误，请重试");
    } finally {
      setDeletingId(null);
    }
  }

  const emptyState = (
    <>
      <span className="grid size-9 place-items-center rounded-lg bg-secondary text-muted-foreground/70">
        <ImageIcon className="size-4" strokeWidth={1.7} aria-hidden="true" />
      </span>
      <p className="mt-2 text-[10.5px] text-muted-foreground">
        {admin
          ? "还没有照片。拖拽图片到这里，或点击「添加照片」。"
          : "还没有照片。"}
      </p>
    </>
  );

  // 没有照片时不展示「活动瞬间」卡片；站主仍保留一个紧凑的上传入口
  if (items.length === 0) {
    if (!admin) return null;
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="rounded-full border-dashed border-border/80 bg-card/70 text-[11.5px] font-semibold text-muted-foreground shadow-none hover:text-foreground"
        >
          {uploading ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Plus className="size-3.5" />
          )}
          添加活动照片
        </Button>
        {error ? <span className="text-[10.5px] text-destructive">{error}</span> : null}
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          multiple
          onChange={(event) => {
            void uploadFiles(event.target.files);
            event.target.value = "";
          }}
          className="hidden"
        />
      </div>
    );
  }

  return (
    <section className="rounded-[28px] border border-border/80 bg-card px-[22px] py-4 shadow-[var(--shadow-card)] max-sm:rounded-[20px] max-sm:px-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.01em]">活动瞬间</h2>
          <p className="mt-0.5 text-[11px] text-muted-foreground">沿途照片，点击放大查看</p>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-full border border-border/70 bg-secondary/50 px-2.5 py-1 text-[10px] font-semibold text-muted-foreground">
            {items.length} 张照片
          </span>
          {admin ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => inputRef.current?.click()}
              disabled={uploading}
              className="h-8 rounded-full border-border/80 bg-card px-3.5 text-[11.5px] font-semibold shadow-[var(--shadow-soft)]"
            >
              {uploading ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Plus className="size-3.5" />
              )}
              添加照片
            </Button>
          ) : null}
        </div>
      </header>

      {error ? (
        <p className="mt-3 rounded-lg bg-destructive/10 px-3 py-1.5 text-[11px] text-destructive">
          {error}
        </p>
      ) : null}

      <div
        onDragOver={
          admin
            ? (event) => {
                event.preventDefault();
                setDragging(true);
              }
            : undefined
        }
        onDragLeave={
          admin
            ? (event) => {
                if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
                setDragging(false);
              }
            : undefined
        }
        onDrop={
          admin
            ? (event) => {
                event.preventDefault();
                setDragging(false);
                void uploadFiles(event.dataTransfer.files);
              }
            : undefined
        }
        className={cn(
          "mt-3 rounded-2xl transition-shadow",
          dragging && "ring-2 ring-ring/40"
        )}
      >
        {items.length === 0 ? (
          admin ? (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={uploading}
              className="flex min-h-[118px] w-full flex-col items-center justify-center rounded-2xl border border-dashed border-border/80 bg-secondary/15 px-4 py-5 text-center transition-colors hover:bg-secondary/30 disabled:cursor-wait"
            >
              {uploading ? (
                <>
                  <Loader2 className="size-5 animate-spin text-muted-foreground" />
                  <p className="mt-2 text-[10.5px] text-muted-foreground">上传中…</p>
                </>
              ) : (
                emptyState
              )}
            </button>
          ) : (
            <div className="flex min-h-[118px] w-full flex-col items-center justify-center rounded-2xl border border-dashed border-border/80 bg-secondary/15 px-4 py-5 text-center">
              {emptyState}
            </div>
          )
        ) : (
          <div className="grid grid-cols-3 gap-2 max-sm:grid-cols-2">
            {items.map((photo, index) => (
              <div
                key={photo.id}
                className="group relative aspect-[16/10] overflow-hidden rounded-2xl bg-secondary/60"
              >
                <button
                  type="button"
                  onClick={() => setActive(index)}
                  aria-label={`查看第 ${index + 1} 张照片`}
                  className="block h-full w-full cursor-zoom-in"
                >
                  {/* 图片由 R2 / 本地代理路由按需读取，不走 next/image 优化 */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/photos/${photo.id}`}
                    alt={photo.caption ?? `${title} 活动照片`}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                </button>

                {admin ? (
                  <button
                    type="button"
                    onClick={() => void removePhoto(photo.id)}
                    disabled={deletingId === photo.id}
                    aria-label="删除这张照片"
                    className="absolute top-2 right-2 grid size-7 place-items-center rounded-full bg-black/45 text-white opacity-90 backdrop-blur transition-[background-color,opacity] hover:bg-destructive hover:opacity-100 disabled:opacity-100"
                  >
                    {deletingId === photo.id ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="size-3.5" />
                    )}
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        multiple
        onChange={(event) => {
          void uploadFiles(event.target.files);
          event.target.value = "";
        }}
        className="hidden"
      />

      {active !== null && items[active] ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="查看活动照片"
          onClick={close}
          className="fixed inset-0 z-[70] flex flex-col bg-black/80 backdrop-blur-sm"
        >
          <div className="flex flex-none items-center justify-between px-4 py-3 text-white/75">
            <span className="text-[11px] tabular-nums">
              {active + 1} / {items.length}
            </span>
            <button
              type="button"
              onClick={close}
              aria-label="关闭大图"
              className="grid size-8 place-items-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="size-4.5" />
            </button>
          </div>

          <div
            className="flex min-h-0 flex-1 items-center justify-center gap-3 px-4"
            onClick={(event) => event.stopPropagation()}
          >
            {items.length > 1 ? (
              <button
                type="button"
                onClick={() =>
                  setActive((index) =>
                    index === null ? index : (index - 1 + items.length) % items.length
                  )
                }
                aria-label="上一张"
                className="grid size-9 flex-none place-items-center rounded-full bg-white/10 text-white/80 transition-colors hover:bg-white/20 hover:text-white"
              >
                <ChevronLeft className="size-5" />
              </button>
            ) : null}

            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/photos/${items[active].id}`}
              alt={items[active].caption ?? `${title} 活动照片`}
              className="max-h-[calc(100vh-150px)] max-w-full rounded-xl object-contain shadow-[0_24px_80px_-20px_rgba(0,0,0,0.8)]"
            />

            {items.length > 1 ? (
              <button
                type="button"
                onClick={() =>
                  setActive((index) =>
                    index === null ? index : (index + 1) % items.length
                  )
                }
                aria-label="下一张"
                className="grid size-9 flex-none place-items-center rounded-full bg-white/10 text-white/80 transition-colors hover:bg-white/20 hover:text-white"
              >
                <ChevronRight className="size-5" />
              </button>
            ) : null}
          </div>

          {admin ? (
            <div className="flex flex-none justify-center pb-5">
              <button
                type="button"
                onClick={() => void removePhoto(items[active].id)}
                disabled={deletingId === items[active].id}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-semibold text-white/85 transition-colors hover:bg-destructive hover:text-white disabled:opacity-60"
              >
                {deletingId === items[active].id ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Trash2 className="size-3.5" />
                )}
                删除这张照片
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
