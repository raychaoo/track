import { NextResponse, type NextRequest } from "next/server";

/**
 * 边缘缓存策略（免费套餐下唯一能真正降 CPU 的手段）。
 *
 * 背景：本栈热态单请求 CPU 约 12–18ms，已经高于免费版 10ms 上限，并发一上来就会
 * 出现 503「Worker exceeded resource limits」。而页面本身只读、单人写、每分钟才
 * 可能变一次 —— 让匿名整页访问直接命中 Cloudflare 边缘缓存，**请求不进 Worker**，
 * CPU 记 0。（注意：按 Workers Cache 文档，命中仍按标准请求计费，省的是 CPU 不是额度。）
 *
 * 判定规则（只有同时满足才给 public）：
 * 1. GET / HEAD；
 * 2. 没有 `track_admin` cookie（主理人永远绕过缓存，因此不需要 purge 机制）；
 * 3. `Accept` 里有 `text/html` —— RSC 取数用的是 `text/x-component`。
 *    注意：Next 会在进入 middleware 之前就把 `rsc` / `next-router-*` 头和
 *    `_rsc` 参数吃掉（实测 url 已被改写），所以只能靠 Accept 区分整页与 RSC。
 *
 * 其余情况一律 `private, no-store`。
 */

const ADMIN_COOKIE = "track_admin";

/**
 * 边缘新鲜期。写入路径都会 purge（导入 / 编辑 / 登录），所以 TTL 只是 purge 失败时的兜底；
 * 60s 会让每个 PoP 每分钟都白回源一次，命中率被压得很低，这里放宽到 5 分钟。
 */
const MAX_AGE_SECONDS = 300;

/** 允许进边缘缓存的整页路径 */
const CACHEABLE = [/^\/$/, /^\/tracks\/?$/, /^\/insights\/?$/, /^\/tracks\/[^/]+\/?$/];

/** 整页缓存都跟着活动数据走，详情页再加一个单条 tag，便于只清一条 */
const ACTIVITIES_CACHE_TAG = "activities";

function cacheTagFor(pathname: string): string {
  const match = /^\/tracks\/([^/]+)\/?$/.exec(pathname);
  if (!match) return ACTIVITIES_CACHE_TAG;
  try {
    return `${ACTIVITIES_CACHE_TAG},track:${decodeURIComponent(match[1])}`;
  } catch {
    return ACTIVITIES_CACHE_TAG;
  }
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 只有这四个页面的 HTML 值得缓存；/import、/api/* 一律不碰
  if (!CACHEABLE.some((pattern) => pattern.test(pathname))) {
    return NextResponse.next();
  }

  const isNavigation = request.method === "GET" || request.method === "HEAD";
  const wantsHtml = (request.headers.get("accept") ?? "").includes("text/html");
  const isAdmin = request.cookies.has(ADMIN_COOKIE);

  const cacheable = isNavigation && wantsHtml && !isAdmin;

  const response = NextResponse.next();
  // Next 会给 HTML 打上 `Vary: rsc, next-router-state-tree, ...`；
  // Workers Caching 会按 Vary 存多份变体（RSC 请求是 no-store，不会写入），
  // 这里保持原样即可，不再尝试改写。
  if (cacheable) {
    // 关键：边缘新鲜期必须用 max-age，不能用 s-maxage —— 后者会按 RFC 9111
    // 关掉 stale-while-revalidate / stale-if-error。stale-if-error 让我们在
    // Worker 偶发 1102 时继续吐旧页面，而不是给访客一个错误页。
    response.headers.set(
      "Cache-Control",
      `public, max-age=${MAX_AGE_SECONDS}, stale-while-revalidate=600, stale-if-error=86400`
    );
    // 写入时按 tag 清（见 lib/cache/purge.ts）：清页面不会顺带清掉点集 / 照片这些 immutable 响应
    response.headers.set("Cache-Tag", cacheTagFor(pathname));
  } else {
    response.headers.set("Cache-Control", "private, no-store");
  }
  return response;
}

export const config = {
  matcher: ["/", "/tracks", "/tracks/:slug*", "/insights"],
};
