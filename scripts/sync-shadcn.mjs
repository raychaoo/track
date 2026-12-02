/**
 * shadcn CLI 在我们的私有 npm 源上装不动（上游 @babel/* 版本还没同步过来），
 * 所以改成直接从 registry 拉源码落盘：
 *
 *   node scripts/sync-shadcn.mjs button card badge select separator toggle-group skeleton
 *
 * 只会写 components/ui/<name>.tsx，依赖仍需手动 npm i（脚本会打印出来）。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const names = process.argv.slice(2);
if (!names.length) {
  console.error("usage: node scripts/sync-shadcn.mjs <component...>");
  process.exit(1);
}

const deps = new Set();

for (const name of names) {
  const url = `https://ui.shadcn.com/r/styles/new-york/${name}.json`;
  const res = await fetch(url);
  if (!res.ok) {
    console.error(`${name}: ${res.status}`);
    process.exitCode = 1;
    continue;
  }
  const payload = await res.json();
  (payload.dependencies || []).forEach((d) => deps.add(d));

  for (const file of payload.files || []) {
    const target = path.join(root, "components", "ui", path.basename(file.path));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, file.content);
    console.log(`wrote ${path.relative(root, target)}`);
  }
}

if (deps.size) console.log(`\ninstall: npm i ${[...deps].join(" ")}`);
