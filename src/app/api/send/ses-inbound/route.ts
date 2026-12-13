import { NextResponse } from "next/server";
import { recordReply } from "@/lib/send-data";
import { mailText, readRaw } from "@/lib/ses-inbound";
import { hostOk, verifySns, type Sns } from "../ses-webhook/verify";
import { unquote } from "../webhook/verify";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// SES 수신(SNS 알림 + S3 원문): 센드 답장 r+<token>@<답장 도메인> 을 읽어 recordReply 로 넘긴다.
// SES_INBOUND_TOPIC_ARN 이 없으면 어떤 요청도 받지 않는다. 토큰이 없거나 모르는 메일은 200 으로 받고 로그만 남긴다.
const getCert = async (u: string) => { const r = await fetch(u); if (!r.ok) throw new Error("cert"); return r.text(); };
const bad = (s: number, e: string) => NextResponse.json({ error: e }, { status: s });
export async function POST(req: Request) {
  let m: Sns;
  try { m = JSON.parse(await req.text()) as Sns; } catch { return bad(400, "bad"); }
  if (!(await verifySns(m, process.env.SES_INBOUND_TOPIC_ARN ?? "", getCert))) { console.log(`ses-inbound rejected=sns_signature type=${m?.Type}`); return bad(401, "unauthorized"); }
  if (m.Type === "SubscriptionConfirmation") {
    if (!hostOk(m.SubscribeURL ?? "")) return bad(400, "bad_subscribe_url");
    const r = await fetch(m.SubscribeURL!);
    return r.ok ? NextResponse.json({ ok: true, confirmed: true }) : bad(502, "confirm_failed");
  }
  if (m.Type !== "Notification") return NextResponse.json({ ok: true });
  let ev: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  try { ev = JSON.parse(m.Message); } catch { return bad(400, "bad_message"); }
  const to = ([] as string[]).concat(ev.receipt?.recipients ?? [], ev.mail?.destination ?? []);
  const token = to.map((a) => a.match(/r\+([A-Za-z0-9]{16,24})@/)?.[1]).find(Boolean);
  const id = ev.mail?.messageId as string | undefined;
  if (ev.notificationType !== "Received" || !token || !id) { console.log(`ses-inbound skipped=no_token msg=${id ?? "-"}`); return NextResponse.json({ ok: true }); }
  const bucket = process.env.SES_INBOUND_BUCKET;
  if (!bucket) { console.log("ses-inbound skipped=no_bucket"); return bad(500, "no_bucket"); }
  // 객체 키는 알림의 action.objectKey 를 쓰되, 버킷은 환경변수 값만 쓴다(알림 안의 버킷 이름은 믿지 않는다).
  const key = ev.receipt?.action?.objectKey ?? id;
  const text = unquote(await mailText(await readRaw(bucket, key))).slice(0, 8000);
  if (text) await recordReply(token, text);
  console.log(`ses-inbound msg=${id} result=${text ? "recorded" : "empty"}`);
  return NextResponse.json({ ok: true });
}
