#!/usr/bin/env node
/**
 * 补齐存量活动的 region_json（省份 / 城市归属）。
 *
 * 现在的导入流程是浏览器算好再提交；这个脚本只是把 82 条历史数据补上，
 * 它逐批调用受管接口，每批几条，避免单个请求把免费版的 10ms CPU 配额打爆。
 *
 * 用法（先确认已经 `wrangler secret put BACKFILL_TOKEN`）：
 *   $env:BACKFILL_TOKEN="..."; node scripts/backfill-region.mjs
 *   bash: BACKFILL_TOKEN=... node scripts/backfill-region.mjs
 *
 * 可选环境变量：TRACK_BASE（默认 https://track.raychaooo.com）、BATCH（默认 5）。
 */
const base = (process.env.TRACK_BASE ?? "https://track.raychaooo.com").replace(/\/$/, "");
const token = process.env.BACKFILL_TOKEN;
const batch = Number(process.env.BATCH ?? 5);

if (!token) {
  console.error("缺少 BACKFILL_TOKEN（wrangler secret put 设置的那个值）");
  process.exit(1);
}

let previous = null;
for (let round = 1; round <= 60; round += 1) {
  const res = await fetch(`${base}/api/admin/backfill-region?limit=${batch}`, {
    method: "POST",
    headers: { "x-backfill-token": token },
  });
  if (!res.ok) {
    console.error(`第 ${round} 批失败：HTTP ${res.status} ${await res.text()}`);
    process.exit(1);
  }
  const data = await res.json();
  console.log(`第 ${round} 批：补齐 ${data.updated} 条，剩余 ${data.remaining} 条`);

  if (!data.remaining) {
    console.log("全部补齐");
    break;
  }
  if (data.updated === 0 && previous === data.remaining) {
    console.error("没有进展，退出（剩下的行可能没有轨迹数据）");
    process.exit(1);
  }
  previous = data.remaining;
  await new Promise((r) => setTimeout(r, 300));
}
