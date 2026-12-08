import { db, must } from "@/lib/db";
import { pickLocale, t } from "@/lib/i18n";
import { readOffCode, muteConversation, offVia } from "@/lib/notify/off";
import { openLink } from "@/lib/notify/contact";
import { createLinkToken } from "@/lib/linkkey";
import { esc } from "@/lib/mail";

// 답변 알림 끄기 주소(quiry.me/n/<코드>): 메일 아래 링크와 문자가 같은 주소를 쓴다. 로그인 없이 누르면 그 문의의 알림을 바로 끄고,
// 사이트를 열어 위젯 내 정보로 보낸다(열쇠 앞의 "off~" 가 신호). 사이트를 열 수 없으면 quiry.me/c 의 문의 페이지로 보낸다. quiry 링크 기능과 상관없이 동작한다.
export const dynamic = "force-dynamic";

const page = (L: string, msg: string, status = 200) => new Response(
  `<!doctype html><html lang="${L}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>quiry</title><body style="margin:0;background:#F1F2F6;font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#0B1020"><p style="margin:20vh 24px;text-align:center;font-size:17px">${esc(msg)}</p></body></html>`,
  { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" } });

export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const L = pickLocale(req.headers.get("accept-language")); // 로그인 전 화면은 브라우저 언어
  try {
    const o = await readOffCode((await params).code);
    if (!o) return page(L, t(L, "mail.mute.invalidLink"), 404);
    await muteConversation(o.conv, offVia(o.channel)); // 이미 꺼져 있어도 같은 결과(멱등)
    const conv = must(await db().from("conversations").select("widget_id,page_url,form_id").eq("id", o.conv).maybeSingle()) as { widget_id: string | null; page_url: string | null; form_id: string | null } | null;
    const kind = o.channel === "sms" ? "phone" : "email";
    const id = must(await db().from("contact_identities").select("kind,value").eq("contact_id", o.contact).eq("kind", kind).limit(1).maybeSingle()) as { kind: string; value: string } | null;
    if (!conv || !id) return page(L, t(L, "notify.off.done"));
    const w = conv.widget_id ? must(await db().from("widgets").select("allowed_origins,core_seen_at,page_slug").eq("id", conv.widget_id).maybeSingle()) as { allowed_origins: string[]; core_seen_at: string | null; page_slug: string | null } | null : null;
    const key = await createLinkToken({ ws: o.ws, conv: o.conv, contact: o.contact, kind: id.kind, value: id.value }).catch(() => null);
    if (!key) return page(L, t(L, "notify.off.done"));
    const url = openLink({ pageUrl: conv.page_url, installed: !!w?.core_seen_at, fallbackOrigin: conv.form_id ? null : w?.allowed_origins?.[0] ?? null, slug: w?.page_slug, convId: o.conv, key: `off~${key}` });
    return new Response(null, { status: 302, headers: { location: url, "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  } catch {
    return page(L, t(L, "mail.mute.retry"), 500);
  }
}
