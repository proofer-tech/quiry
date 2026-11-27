import { NextResponse } from "next/server";
import {
  ApiError, findVisitor, identifyVisitor, isEmail, postVisitorMessage,
  threadForPublicToken, threadForVisitor,
} from "@/lib/service";
import type { Message } from "@/lib/db";

export const dynamic = "force-dynamic";

const publicMessages = (ms: Message[]) =>
  ms.filter((m) => m.source === "quiry").map((m) => ({ id: m.id, sender: m.sender, body: m.body, created_at: m.created_at }));

function fail(e: unknown) {
  const status = e instanceof ApiError ? e.status : 500;
  if (status === 500) console.error(e);
  return NextResponse.json({ error: status === 500 ? "서버 오류" : (e as Error).message }, { status });
}

async function load(token: string | null, conv: string | null) {
  if (conv) return threadForPublicToken(conv);
  if (!token) throw new ApiError(400, "token 이 필요합니다");
  const contact = await findVisitor(token);
  if (!contact) throw new ApiError(401, "세션이 만료되었습니다");
  return threadForVisitor(contact);
}

export async function GET(req: Request) {
  try {
    const u = new URL(req.url);
    const t = await load(u.searchParams.get("token"), u.searchParams.get("conv"));
    return NextResponse.json({
      contact: { email: t.contact.email, name: t.contact.name },
      conversation: t.conversation ? { status: t.conversation.status } : null,
      messages: publicMessages(t.messages),
    });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  try {
    const b = (await req.json().catch(() => ({}))) as {
      token?: string; conv?: string; body?: string; email?: string; name?: string;
      site?: string; spot?: string; page_url?: string; website?: string;
    };
    if (b.website) return NextResponse.json({ ok: true }); // 허니팟
    const t = await load(b.token ?? null, b.conv ?? null);
    let contact = t.contact;
    if (b.email || b.name) {
      if (b.email && !isEmail(b.email)) throw new ApiError(400, "이메일 주소를 확인해 주세요");
      contact = await identifyVisitor(contact, { email: b.email, name: b.name });
    }
    const next = await postVisitorMessage(contact, {
      body: String(b.body ?? ""),
      site: b.site, spot: b.spot, pageUrl: b.page_url,
      conversation: t.conversation,
    });
    return NextResponse.json({
      contact: { email: next.contact.email, name: next.contact.name },
      conversation: next.conversation ? { status: next.conversation.status } : null,
      messages: publicMessages(next.messages),
    });
  } catch (e) {
    return fail(e);
  }
}
