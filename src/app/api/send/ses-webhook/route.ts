import { NextResponse } from "next/server";
import { setTenantPause, trackMail } from "@/lib/send-data";
import { hostOk, interpret, verifySns, type Sns } from "./verify";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// SES 웹훅: SNS(서명 검증)로 오는 SES 이벤트와 EventBridge tenant 상태 이벤트를 센드 기록에 반영한다.
// EventBridge 직접 호출은 SES_WEBHOOK_SECRET 이 Authorization: Bearer 로 맞을 때만 받는다. 둘 다 없으면 아무것도 받지 않는다.
const getCert = async (u: string) => { const r = await fetch(u); if (!r.ok) throw new Error("cert"); return r.text(); };
const bad = (s: number, e: string) => NextResponse.json({ error: e }, { status: s });
export async function POST(req: Request) {
  let j: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  try { j = JSON.parse(await req.text()); } catch { return bad(400, "bad"); }
  let ev = j;
  if (typeof j.Type === "string") {
    const m = j as unknown as Sns;
    if (!(await verifySns(m, process.env.SES_EVENTS_TOPIC_ARN ?? "", getCert))) return bad(401, "unauthorized");
    if (m.Type === "SubscriptionConfirmation") {
      if (!hostOk(m.SubscribeURL ?? "")) return bad(400, "bad_subscribe_url");
      const r = await fetch(m.SubscribeURL!);
      return r.ok ? NextResponse.json({ ok: true, confirmed: true }) : bad(502, "confirm_failed");
    }
    if (m.Type !== "Notification") return NextResponse.json({ ok: true });
    try { ev = JSON.parse(m.Message); } catch { return bad(400, "bad_message"); }
  } else {
    const sec = process.env.SES_WEBHOOK_SECRET;
    if (!sec || req.headers.get("authorization") !== `Bearer ${sec}`) return bad(401, "unauthorized");
  }
  const a = interpret(ev);
  if (a.op === "track") await trackMail(a.id, a.kind, a.at);
  else if (a.op === "tenant") await setTenantPause(a, a.paused, a.reason, a.at);
  return NextResponse.json({ ok: true });
}
