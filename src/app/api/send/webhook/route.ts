import { NextResponse } from "next/server";
import { recordReply, trackMail } from "@/lib/send-data";
import { unquote, verify } from "./verify";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Resend 웹훅(Svix 서명): 보낸 메일의 열람, 클릭, 반송, 스팸 신고와 받은 답장을 센드 기록에 반영한다.
// RESEND_WEBHOOK_SECRET(whsec_...)이 없으면 어떤 요청도 받지 않는다.
type Payload = { type: string; created_at?: string; data?: { email_id?: string; to?: string[] | string; click?: { link?: string } } };
const KIND: Record<string, "delivered" | "opened" | "clicked" | "bounced" | "complained"> = {
  "email.delivered": "delivered", "email.opened": "opened", "email.clicked": "clicked", "email.bounced": "bounced", "email.complained": "complained",
};
export async function POST(req: Request) {
  const body = await req.text();
  const h = req.headers;
  if (!verify(process.env.RESEND_WEBHOOK_SECRET ?? "", h.get("svix-id") ?? "", h.get("svix-timestamp") ?? "", h.get("svix-signature") ?? "", body)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  let ev: Payload;
  try { ev = JSON.parse(body) as Payload; } catch { return NextResponse.json({ error: "bad" }, { status: 400 }); }
  const id = ev.data?.email_id;
  const kind = KIND[ev.type];
  if (kind && id) {
    await trackMail(id, kind, new Date(ev.created_at ?? Date.now()), ev.data?.click?.link);
    return NextResponse.json({ ok: true });
  }
  if (ev.type === "email.received" && id) {
    const to = ([] as string[]).concat(ev.data?.to ?? []);
    const token = to.map((a) => a.match(/r\+([A-Za-z0-9]{16,24})@/)?.[1]).find(Boolean);
    if (token) {
      const r = await fetch(`https://api.resend.com/emails/receiving/${id}`, { headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY ?? ""}` } });
      const m = r.ok ? ((await r.json()) as { text?: string; html?: string }) : null;
      const text = unquote(m?.text ?? (m?.html ?? "").replace(/<[^>]+>/g, " ")).slice(0, 8000);
      if (text) await recordReply(token, text);
    }
  }
  return NextResponse.json({ ok: true });
}
