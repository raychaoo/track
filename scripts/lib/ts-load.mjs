/**
 * 让 .mjs 维护脚本直接调用 lib/ 下的 TypeScript 纯函数。
 *
 * 为什么需要它：重建数据集（scripts/rebuild-dataset.mjs）要算的派生字段
 * （分段 / 心率区间 / 轮廓 / 网格 / 缩略图）和站点里跑的必须是同一份实现，
 * 复制一遍 logic 迟早会漂。这里用 TypeScript 自带编译器把 lib/ 整体转成
 * data/.cache/tslib/*.js，再按需 import —— 只转译不打包，零额外依赖。
 *
 * 只处理 .ts（不含 .tsx），并且只应 import 不依赖运行时（next/react/cloudflare）的模块。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "..", "..");
const CACHE = path.join(ROOT, "data", ".cache", "tslib");

/** 收集目录下所有 .ts 文件（跳过 .tsx / .d.ts） */
function collectTs(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectTs(full));
    else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts")) out.push(full);
  }
  return out;
}

/** 一次性的 JSON 模块：把 data/*.json 包成 ESM default export（产物落在缓存目录里） */
function jsonShim(jsonPath) {
  const target = pathToFileURL(jsonPath).href;
  const rel = path.relative(path.join(ROOT, "data"), jsonPath).replace(/\\/g, "/");
  const shimPath = path.join(CACHE, "json", `${rel}.mjs`);
  if (!fs.existsSync(shimPath)) {
    fs.mkdirSync(path.dirname(shimPath), { recursive: true });
    fs.writeFileSync(
      shimPath,
      `import fs from "node:fs";\nexport default JSON.parse(fs.readFileSync(new URL(${JSON.stringify(target)}), "utf8"));\n`
    );
  }
  return shimPath;
}

function toOutPath(fromFile) {
  const rel = path.relative(ROOT, fromFile).replace(/\\/g, "/");
  return path.join(CACHE, rel.replace(/\.ts$/, ".js"));
}

/** 把 "@/lib/x"、"./x" 这类无扩展名导入改写成 Node 能解析的路径 */
function rewriteSpecifier(spec, fromFile, outFile) {
  if (!spec.startsWith(".") && !spec.startsWith("@/")) return spec;

  const isAlias = spec.startsWith("@/");
  const base = isAlias ? path.join(ROOT, spec.slice(2)) : path.resolve(path.dirname(fromFile), spec);

  if (base.endsWith(".json")) {
    const shimPath = jsonShim(base);
    const rel = path.relative(path.dirname(outFile), shimPath).replace(/\\/g, "/");
    return rel.startsWith(".") ? rel : `./${rel}`;
  }

  const outTarget = path.join(CACHE, path.relative(ROOT, `${base}.ts`).replace(/\.ts$/, ".js"));
  const rel = path.relative(path.dirname(outFile), outTarget).replace(/\\/g, "/");
  return rel.startsWith(".") ? rel : `./${rel}`;
}

function transpile(fromFile) {
  const source = fs.readFileSync(fromFile, "utf8");
  const outFile = toOutPath(fromFile);
  const { outputText } = ts.transpileModule(source, {
    fileName: fromFile,
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
      isolatedModules: true,
      esModuleInterop: true,
    },
  });

  const code = outputText.replace(
    /(\bfrom\s*|\bimport\s*\(\s*)(["'])([^"']+)\2/g,
    (_match, keyword, quote, spec) =>
      `${keyword}${quote}${rewriteSpecifier(spec, fromFile, outFile)}${quote}`
  );

  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, code);
  return outFile;
}

let built = false;

/** 编译 lib/ 并返回 import(".../lib/xxx.js") 用的 URL */
export async function loadLib(entry) {
  if (!built) {
    for (const file of collectTs(path.join(ROOT, "lib"))) transpile(file);
    built = true;
  }
  const target = path.join(CACHE, "lib", `${entry}.js`);
  if (!fs.existsSync(target)) throw new Error(`未找到 ${entry}（只支持 lib/ 下的 .ts）`);
  return import(pathToFileURL(target).href);
}
