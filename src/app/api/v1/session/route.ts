import { NextResponse } from "next/server";
import { ApiError, getOrCreateVisitor, identifyVisitor } from "@/lib/service";

export const dynamic = "force-dynamic";

// 위젯 iframe(같은 origin)만 부른다. 방문자 토큰을 만들거나 확인하고, 로그인 사용자 정보와 이메일을 붙인다.
export async function POST(req: Request) {
  try {
    const b = (await req.json().catch(() => ({}))) as { token?: string; user?: { id?: string; email?: string; name?: string } };
    let contact = await getOrCreateVisitor(b.token ?? null);
    if (b.user) contact = await identifyVisitor(contact, b.user);
    return NextResponse.json({ token: contact.visitor_token, contact: { email: contact.email, name: contact.name } });
  } catch (e) {
    const status = e instanceof ApiError ? e.status : 500;
    if (status === 500) console.error(e);
    return NextResponse.json({ error: status === 500 ? "서버 오류" : (e as Error).message }, { status });
  }
}
