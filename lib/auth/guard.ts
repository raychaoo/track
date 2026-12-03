import { cache } from "react";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, adminSecret, verifySession } from "@/lib/auth/admin";
import { OWNER_LABEL } from "@/lib/identity";

/**
 * 服务端统一入口：判断当前请求是否是主理人。
 *
 * 用 React cache 包一层：布局与页面（/import、/tracks/[slug]）都会调用它，
 * 同一请求内只验一次签名，避免重复的 crypto 调用。
 */
export const isAdmin = cache(async (): Promise<boolean> => {
  const secret = adminSecret();
  if (!secret) return false;
  const store = await cookies();
  return verifySession(store.get(ADMIN_COOKIE)?.value, secret);
});

/** API 里用：没登录直接返回 401 响应，登录返回 null 表示放行 */
export async function guardAdmin(): Promise<Response | null> {
  const secret = adminSecret();
  if (!secret) {
    return Response.json(
      { error: "服务端还没配置 SESSION_SECRET" },
      { status: 503 }
    );
  }
  const store = await cookies();
  const ok = await verifySession(store.get(ADMIN_COOKIE)?.value, secret);
  if (!ok) return Response.json({ error: `需要${OWNER_LABEL}身份` }, { status: 401 });
  return null;
}
