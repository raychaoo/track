import { cache } from "react";
import { getD1 } from "@/lib/db/raw";

/**
 * 全站评论总开关。
 *
 * 为什么放 D1 `settings` 表，而不是：
 * - 环境变量：`NEXT_PUBLIC_*` 是构建期内联的，改一次要重新部署；
 * - 每条活动一列：总开关要能一次关掉全部，逐条写不现实；
 * - `unstable_cache`：这就是一行主键查询（~0.1ms），详情页本来就要读两次 D1，
 *   再为它维护一个缓存 tag 反而多一条失效路径。页面本身靠边缘缓存兜（见 middleware.ts）。
 *
 * 语义：`false` = 访客看不到评论区。主理人仍然能看到开关和「已关闭」提示，
 * 否则关掉之后就没地方点回来了。单条活动的开关在 activities.comments_enabled。
 */
export interface CommentSettings {
  enabled: boolean;
}

const SETTING_KEY = "comments_enabled";
const LOCAL_SETTINGS_FILE = "local-settings.json";

interface LocalSettingsFile {
  commentsEnabled?: boolean;
}

/** 同一请求内只读一次（详情页 / 导入页各一次，不会重复打 D1） */
export const getCommentSettings = cache(async (): Promise<CommentSettings> => {
  const db = await getD1();
  if (!db) return { enabled: await readLocalEnabled() };

  try {
    const row = await db
      .prepare("SELECT value FROM settings WHERE key = ?")
      .bind(SETTING_KEY)
      .first<{ value: string }>();
    // 没有这一行（迁移没跑）时按默认「开启」，不要让详情页 500
    return { enabled: row ? row.value !== "0" : true };
  } catch {
    return { enabled: true };
  }
});

/** 兼容只需要布尔值的调用方 */
export async function getCommentsEnabled(): Promise<boolean> {
  return (await getCommentSettings()).enabled;
}

/** 写总开关：D1 走 upsert，本地 next dev 落到 data/local-settings.json */
export async function setCommentsEnabled(enabled: boolean): Promise<void> {
  const db = await getD1();
  if (!db) {
    await writeLocalEnabled(enabled);
    return;
  }
  await db
    .prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    )
    .bind(SETTING_KEY, enabled ? "1" : "0")
    .run();
}

/**
 * 本地开发没有 D1：读写 data/local-settings.json。
 * node:path / node:fs 用动态 import，避免它们被静态打进 Worker 产物。
 */
async function localFile(): Promise<string> {
  const path = (await import("node:path")).default;
  return path.join(process.cwd(), "data", LOCAL_SETTINGS_FILE);
}

async function readLocalEnabled(): Promise<boolean> {
  try {
    const [fs, file] = await Promise.all([import("node:fs/promises"), localFile()]);
    const parsed = JSON.parse(await fs.readFile(file, "utf8")) as LocalSettingsFile;
    return typeof parsed.commentsEnabled === "boolean" ? parsed.commentsEnabled : true;
  } catch {
    // 没改过 / 文件还没生成：默认开启
    return true;
  }
}

async function writeLocalEnabled(enabled: boolean): Promise<void> {
  const [fs, file] = await Promise.all([import("node:fs/promises"), localFile()]);
  let current: LocalSettingsFile = {};
  try {
    current = JSON.parse(await fs.readFile(file, "utf8")) as LocalSettingsFile;
  } catch {
    /* 第一次修改：直接写新文件 */
  }
  await fs.mkdir((await import("node:path")).default.dirname(file), { recursive: true });
  await fs.writeFile(
    file,
    JSON.stringify({ ...current, commentsEnabled: enabled }, null, 2),
    "utf8"
  );
}
