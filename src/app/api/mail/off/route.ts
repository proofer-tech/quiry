import { setChannel } from "@/lib/notify/off";
import { readMuteToken } from "@/lib/mail";
import { pickLocale, t } from "@/lib/i18n";

// 메일의 "이 주소로 오는 답변 메일 끄기" 링크. 서명된 토큰의 고객 메일 알림을 끈다.
// 옛 메일(30일 안)의 링크: 그 연락처의 메일 채널 전체를 끈다. 새 메일은 문의 하나를 끄는 /n/<코드> 를 쓴다.
export async function GET(req: Request) {
  const tk = new URL(req.url).searchParams.get("t") ?? "";
  const L = pickLocale(req.headers.get("accept-language")); // 로그인 전 화면은 브라우저 언어
  const v = readMuteToken(tk);
  const page = (msg: string, status = 200) => new Response(
    `<!doctype html><html lang="${L}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>quiry</title><body style="margin:0;background:#F1F2F6;font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#0B1020"><p style="margin:20vh 24px;text-align:center;font-size:17px">${msg}</p></body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  if (!v) return page(t(L, "mail.mute.invalidLink"), 400);
  try { await setChannel(v.c, "email", false, "mail_link"); } catch { return page(t(L, "mail.mute.retry"), 500); }
  return page(t(L, "mail.mute.done"));
}
