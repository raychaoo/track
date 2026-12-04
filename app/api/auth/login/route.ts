import { NextResponse } from "next/server";
import {
  adminSecret,
  createSession,
  safeEqual,
  sessionCookie,
} from "@/lib/auth/admin";
import { purgeWorkerCache } from "@/lib/cache/purge";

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
    // 失败后拖 350ms：口令是唯一凭据，靠这个把在线撞库的速率压到没有意义
    await new Promise((resolve) => setTimeout(resolve, 350));
    return NextResponse.json({ error: "口令不正确，请再试一次" }, { status: 401 });
  }

  const session = await createSession(secret);
  // 登录后清一次边缘缓存：否则主理人可能命中游客那份缓存页（Cache key 不含 Cookie），
  // 看不到顶栏的主理人入口与页面上的编辑/导出按钮
  await purgeWorkerCache();
  const res = NextResponse.json({ ok: true });
  res.headers.append("Set-Cookie", sessionCookie(session));
  return res;
}
