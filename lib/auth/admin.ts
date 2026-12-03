/**
 * 主理人身份：一个 HMAC 签名的 cookie。
 * Web Crypto 在 Workers 与 Node 18+ 都有，所以同一份实现两处通用。
 *
 * CPU 约束（Cloudflare 免费套餐 10ms/请求）：
 * - 访客没有 cookie 时 verifySession 直接返回，一次 crypto 都不做；
 * - 主理人请求只做 1 次 HMAC + 等长字符串比较，签名密钥在 isolate 内缓存复用，
 *   不再每个请求 importKey 一次。
 */

export const ADMIN_COOKIE = "track_admin";
const TTL_DAYS = 7;

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** 同一个 isolate 里密钥不变，缓存住 CryptoKey，省掉每个请求的 importKey */
let cachedKey: { secret: string; key: CryptoKey } | null = null;

async function hmacKey(secret: string): Promise<CryptoKey> {
  if (cachedKey && cachedKey.secret === secret) return cachedKey.key;
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  cachedKey = { secret, key };
  return key;
}

async function hmac(secret: string, payload: string): Promise<string> {
  const key = await hmacKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return b64url(new Uint8Array(sig));
}

/** 长度无关的常数时间比较，避免 token 被按位试探 */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([hmac("cmp", a), hmac("cmp", b)]);
  if (ha.length !== hb.length) return false;
  let diff = 0;
  for (let i = 0; i < ha.length; i += 1) diff |= ha.charCodeAt(i) ^ hb.charCodeAt(i);
  return diff === 0;
}

/** 等长字符串的常数时间比较：签名本来就等长，不必再跑一遍 HMAC */
function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function createSession(secret: string): Promise<string> {
  const exp = Date.now() + TTL_DAYS * 86400000;
  const payload = `v1.${exp}`;
  return `${payload}.${await hmac(secret, payload)}`;
}

export async function verifySession(
  cookie: string | undefined,
  secret: string
): Promise<boolean> {
  if (!cookie) return false;
  const parts = cookie.split(".");
  if (parts.length !== 3) return false;
  const [version, expStr, sig] = parts;
  if (version !== "v1") return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const expected = await hmac(secret, `${version}.${expStr}`);
  return constantTimeEqual(sig, expected);
}

export function sessionCookie(value: string, maxAge = TTL_DAYS * 86400): string {
  return [
    `${ADMIN_COOKIE}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
    // 本地 http 也要能登录，所以 Secure 只在生产加
    process.env.NODE_ENV === "production" ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

/** 清空口令：同名 cookie 写空值 + Max-Age=0，浏览器立刻丢弃 */
export function clearSessionCookie(): string {
  return [
    `${ADMIN_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
    process.env.NODE_ENV === "production" ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

export function adminSecret(): string | null {
  return process.env.SESSION_SECRET || null;
}
