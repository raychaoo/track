#!/usr/bin/env node
/**
 * 在 open-next 项目里直接跑 `wrangler deploy`。
 *
 * Wrangler 检测到 OpenNext 项目会自动转调 `opennextjs-cloudflare deploy`，
 * 而那条命令在部署前会先跑 populate-cache：把构建期预渲染的产物推到远端 R2。
 * 本项目所有页面都是 force-dynamic，没有需要预热的产物，这一步纯属空转；
 * 在不稳定的网络下它还会因为写不进 R2 而让整次部署失败。
 *
 * 设置 OPEN_NEXT_DEPLOY=true 就是官方给「不要递归」用的开关，见
 * node_modules/@opennextjs/cloudflare/dist/cli/commands/deploy.js 里的注释。
 * 增量缓存会在运行时按请求懒生成，首次访问慢一点，之后命中 R2。
 */
import { spawnSync } from "node:child_process";
import path from "node:path";

const wranglerBin = path.join("node_modules", "wrangler", "bin", "wrangler.js");
const result = spawnSync(process.execPath, [wranglerBin, "deploy", ...process.argv.slice(2)], {
  stdio: "inherit",
  env: { ...process.env, OPEN_NEXT_DEPLOY: "true" },
});

process.exit(result.status ?? 1);
