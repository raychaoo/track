import { cookies } from "next/headers";
import { ADMIN_COOKIE, adminSecret, verifySession } from "@/lib/auth/admin";

/** 服务端统一入口：判断当前请求是否是站主 */
export async function isAdmin(): Promise<boolean> {
  const secret = adminSecret();
  if (!secret) return false;
  const store = await cookies();
  return verifySession(store.get(ADMIN_COOKIE)?.value, secret);
}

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
  if (!ok) return Response.json({ error: "需要站主身份" }, { status: 401 });
  return null;
}
