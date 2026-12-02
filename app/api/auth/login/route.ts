import { NextResponse } from "next/server";
import {
  adminSecret,
  createSession,
  safeEqual,
  sessionCookie,
} from "@/lib/auth/admin";

export async function POST(request: Request) {
  const expected = process.env.ADMIN_TOKEN;
  const secret = adminSecret();

  if (!expected || !secret) {
    return NextResponse.json(
      { error: "服务端还没配置 ADMIN_TOKEN / SESSION_SECRET" },
      { status: 503 }
    );
  }

  let token = "";
  try {
    const body = (await request.json()) as { token?: string };
    token = body.token ?? "";
  } catch {
    return NextResponse.json({ error: "请求格式不对" }, { status: 400 });
  }

  if (!token || !(await safeEqual(token, expected))) {
    return NextResponse.json({ error: "口令不正确" }, { status: 401 });
  }

  const session = await createSession(secret);
  const res = NextResponse.json({ ok: true });
  res.headers.append("Set-Cookie", sessionCookie(session));
  return res;
}
