import { guardAdmin } from "@/lib/auth/guard";
import { buildGpxPreview } from "@/lib/gpx/preview";

export const runtime = "nodejs";

const MAX_BYTES = 25 * 1024 * 1024;

/**
 * GPX 预览接口。
 *
 * 导入页已经改为**在浏览器里解析**（见 lib/gpx/preview.ts），Worker 不再承担一次导入的
 * XML 解析成本；这个接口保留给脚本 / 外部工具，内部复用同一份纯函数，保证口径一致。
 */
export async function POST(request: Request) {
  const denied = await guardAdmin();
  if (denied) return denied;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "请求格式不对，需要 multipart/form-data" }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return Response.json({ error: "没有收到 GPX 文件" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return Response.json({ error: "GPX 文件不能超过 25MB" }, { status: 413 });
  }
  if (!file.name.toLowerCase().endsWith(".gpx")) {
    return Response.json({ error: "只接受 .gpx 文件" }, { status: 415 });
  }

  const result = await buildGpxPreview(await file.text(), file.name);
  if (!result.ok) {
    return Response.json({ error: result.error }, { status: 422 });
  }
  return Response.json(result.preview);
}
