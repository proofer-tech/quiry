import { db } from "@/lib/db";
import { readMuteToken } from "@/lib/mail";

// 메일의 "이 문의 알림 끄기" 링크. 서명된 토큰의 고객 메일 알림을 끈다.
// ponytail: 대화 단위가 아니라 그 연락처의 그 메일 전체를 끈다(contact_identities.notify). 대화별 끄기는 컬럼 추가 필요.
export async function GET(req: Request) {
  const t = new URL(req.url).searchParams.get("t") ?? "";
  const v = readMuteToken(t);
  const page = (msg: string, status = 200) => new Response(
    `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>quiry</title><body style="margin:0;background:#F1F2F6;font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#0B1020"><p style="margin:20vh 24px;text-align:center;font-size:17px">${msg}</p></body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  if (!v) return page("링크가 올바르지 않거나 만료됐어요.", 400);
  const r = await db().from("contact_identities").update({ notify: false }).eq("contact_id", v.c).eq("kind", "email").eq("value", v.e);
  if (r.error) return page("잠시 뒤 다시 시도해 주세요.", 500);
  return page("이 문의 알림을 껐어요");
}
