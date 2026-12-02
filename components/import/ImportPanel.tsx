"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";

interface ImportResult {
  fileName: string;
  status: "ok" | "error" | "skipped";
  slug?: string;
  distanceKm?: number;
  message?: string;
}

const SPORTS = [
  { value: "cycling", label: "骑行" },
  { value: "hiking", label: "徒步" },
  { value: "other", label: "越野" },
];

export function ImportPanel() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [sport, setSport] = useState("cycling");
  const [files, setFiles] = useState<File[]>([]);
  const [pending, setPending] = useState(false);
  const [results, setResults] = useState<ImportResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  function pick(list: FileList | null) {
    if (!list) return;
    setFiles([...list].filter((f) => f.name.toLowerCase().endsWith(".gpx")));
    setResults(null);
    setError(null);
  }

  async function submit() {
    if (!files.length) return;
    setPending(true);
    setError(null);

    const form = new FormData();
    form.set("sport", sport);
    files.forEach((f) => form.append("files", f));

    try {
      const res = await fetch("/api/activities/import", { method: "POST", body: form });
      const json = (await res.json()) as { results?: ImportResult[]; error?: string };
      if (!res.ok) {
        setError(json.error ?? "导入失败");
        return;
      }
      setResults(json.results ?? []);
      setFiles([]);
      if (inputRef.current) inputRef.current.value = "";
      router.refresh();
    } catch {
      setError("网络错误，请重试");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="max-w-[640px]">
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          pick(e.dataTransfer.files);
        }}
        className="rounded-3xl border border-dashed border-border bg-card/60 px-6 py-10 text-center"
      >
        <p className="text-[13px] font-semibold">把 GPX 拖进来，或点下面选择文件</p>
        <p className="mt-1 text-[11.5px] text-muted-foreground">
          支持一次多个文件，只接受 .gpx
        </p>
        <input
          ref={inputRef}
          type="file"
          accept=".gpx,application/gpx+xml"
          multiple
          onChange={(e) => pick(e.target.files)}
          className="hidden"
        />
        <Button
          type="button"
          variant="outline"
          className="mt-4 rounded-full"
          onClick={() => inputRef.current?.click()}
        >
          选择文件
        </Button>
      </div>

      {files.length ? (
        <ul className="mt-3 flex flex-col gap-1.5">
          {files.map((f) => (
            <li
              key={f.name}
              className="flex items-center justify-between rounded-xl bg-secondary/60 px-3.5 py-2 text-[12px]"
            >
              <span className="truncate">{f.name}</span>
              <span className="flex-none text-muted-foreground">
                {(f.size / 1024).toFixed(0)} KB
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-4 flex items-center gap-3">
        <label className="text-[11.5px] font-semibold text-muted-foreground">运动类型</label>
        <div className="flex gap-1 rounded-full bg-secondary/70 p-0.5">
          {SPORTS.map((s) => (
            <button
              key={s.value}
              type="button"
              onClick={() => setSport(s.value)}
              aria-pressed={sport === s.value}
              className={`rounded-full px-3 py-1.5 text-[11.5px] font-semibold transition-colors ${
                sport === s.value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <Button
          type="button"
          onClick={submit}
          disabled={!files.length || pending}
          className="ml-auto rounded-full"
        >
          {pending ? "写入中…" : `写入 ${files.length || ""} 条`}
        </Button>
      </div>

      {error ? (
        <p className="mt-3 rounded-xl bg-destructive/10 px-3.5 py-2 text-[12px] text-destructive">
          {error}
        </p>
      ) : null}

      {results ? (
        <ul className="mt-3 flex flex-col gap-1.5">
          {results.map((r) => (
            <li
              key={r.fileName + r.status}
              className="flex items-center justify-between rounded-xl bg-secondary/60 px-3.5 py-2 text-[12px]"
            >
              <span className="truncate">{r.fileName}</span>
              <span
                className={
                  r.status === "ok"
                    ? "flex-none text-hiking"
                    : "flex-none text-destructive"
                }
              >
                {r.status === "ok" ? `✓ ${r.distanceKm} km` : r.message}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
