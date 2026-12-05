// lint-staged 只做「格式化 + 整理 import」，不跑 lint。
// 仓库里还有一批历史 lint 诊断（a11y、noNonNullAssertion 等），
// 若放进 pre-commit，改一行老代码就会因存量问题提交不了；
// 全量检查留给 `npm run lint` / `npm run check`，按改动逐步清。
// 注意 --linter-enabled=false：否则 biome check 仍会因 lint 报错而让提交失败。
export default {
  "*.{js,cjs,mjs,jsx,ts,tsx,json,jsonc,css}":
    "biome check --write --linter-enabled=false --no-errors-on-unmatched --files-ignore-unknown=true",
};
