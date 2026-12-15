import { NextResponse } from "next/server";
import { setTenantPause, trackMail } from "@/lib/send-data";
import { hostOk, interpret, sesTenant, verifySns, type Sns } from "./verify";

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
    if (!(await verifySns(m, process.env.SES_EVENTS_TOPIC_ARN ?? "", getCert))) { console.log(`ses-webhook rejected=sns_signature type=${m.Type}`); return bad(401, "unauthorized"); }
    if (m.Type === "SubscriptionConfirmation") {
      if (!hostOk(m.SubscribeURL ?? "")) return bad(400, "bad_subscribe_url");
      const r = await fetch(m.SubscribeURL!);
      return r.ok ? NextResponse.json({ ok: true, confirmed: true }) : bad(502, "confirm_failed");
    }
    if (m.Type !== "Notification") return NextResponse.json({ ok: true });
    try { ev = JSON.parse(m.Message); } catch { return bad(400, "bad_message"); }
  } else {
    const sec = process.env.SES_WEBHOOK_SECRET;
    if (!sec || req.headers.get("authorization") !== `Bearer ${sec}`) { console.log("ses-webhook rejected=direct_auth"); return bad(401, "unauthorized"); }
  }
  const a = interpret(ev);
  // 수신 한 줄 로그: 개인정보(받는 주소)는 남기지 않는다. track 은 DB 함수가 모르는 메시지 ID 를 조용히 무시하므로 "저장 요청" 까지만 안다.
  const type = ev.eventType ?? ev.notificationType ?? ev["detail-type"];
  console.log(`ses-webhook type=${type} msg=${ev.mail?.messageId ?? "-"} tenant=${sesTenant(ev) ?? (a.op === "tenant" ? a.name ?? a.id : undefined) ?? "-"} result=${a.op === "noop" ? "ignored" : a.op}`);
  // 시스템 메일(quiry-system tenant)은 로그만 남긴다. 고객사 발송 기록, 차단 목록, tenant 정지 상태를 바꾸지 않는다.
  const tn = sesTenant(ev) ?? (a.op === "tenant" ? a.name : undefined);
  if (tn === (process.env.SES_SYSTEM_TENANT || "quiry-system")) return NextResponse.json({ ok: true, system: true });
  if (a.op === "track") await trackMail(a.id, a.kind, a.at, a.url);
  else if (a.op === "tenant") await setTenantPause(a, a.paused, a.reason, a.at);
  return NextResponse.json({ ok: true });
}
