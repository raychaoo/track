import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/auth/admin";
import { purgeWorkerCache } from "@/lib/cache/purge";

/** 清除主理人口令：把签名 cookie 置空。幂等，访客重复调用也返回 ok */
export async function POST() {
  // 退出后同样清缓存：主理人的 private 页面与游客页共用 URL
  await purgeWorkerCache();
  const res = NextResponse.json({ ok: true });
  res.headers.append("Set-Cookie", clearSessionCookie());
  return res;
}
