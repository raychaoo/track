import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/auth/admin";

/** 清除主理人口令：把签名 cookie 置空。幂等，访客重复调用也返回 ok */
export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.headers.append("Set-Cookie", clearSessionCookie());
  return res;
}
