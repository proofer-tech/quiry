import { NextResponse } from "next/server";
import { sendAuthMails, verifyHook, type HookBody } from "@/lib/auth-mail";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Supabase Auth Send Email Hook(HTTPS). 로그인 링크 등 Auth 메일을 SES quiry-system 으로 보낸다. 설정 절차는 docs/auth-email-hook.md.
const err = (code: number, message: string) => NextResponse.json({ error: { http_code: code, message } }, { status: code });
export async function POST(req: Request) {
  const raw = await req.text();
  const h = req.headers;
  if (!verifyHook(raw, { id: h.get("webhook-id"), ts: h.get("webhook-timestamp"), sig: h.get("webhook-signature") }, process.env.SEND_EMAIL_HOOK_SECRET ?? "")) {
    console.log("auth-email-hook rejected=signature");
    return err(401, "unauthorized");
  }
  let b: HookBody;
  try { b = JSON.parse(raw); if (!b?.user?.email || !b.email_data?.email_action_type) throw 0; } catch { return err(400, "bad_payload"); }
  try {
    const sent = await sendAuthMails(b);
    if (!sent.length) console.log(`auth-email-hook skipped type=${b.email_data.email_action_type}`);
    return NextResponse.json({});
  } catch (e) {
    console.log(`auth-email-hook failed type=${b.email_data.email_action_type} err=${(e as Error).message}`);
    return err(502, "send_failed");
  }
}
