import { db, must } from "./db";
import { servicesOn } from "./services-on";
import { consentItemByKey, dbDeps } from "./collect";

// 위젯 연락처 카드의 광고 동의 체크(시안 WidgetConsent, D36). 약관과 동의 서비스가 켜져 있고
// 메일 광고 항목에 배포된 문구가 있을 때만 보인다. 기본은 꺼짐이고 체크해서 보낼 때만 cmd_consent 로 기록한다.
export async function widgetAdText(ws: { id: string; settings: Record<string, unknown> }, siteId: string): Promise<string | null> {
  if (!servicesOn(ws.settings).term) return null;
  const it = await consentItemByKey(ws.id, "marketing_email", siteId);
  if (!it) return null;
  const txt = must(await db().from("consent_texts").select("body").eq("item_id", it.id).not("published_at", "is", null).order("effective_on", { ascending: false }).order("seq", { ascending: false }).limit(1)) as { body: string }[];
  return txt[0]?.body ?? null;
}

// 켜짐일 때만 부른다. 서비스가 꺼져 있거나 문구가 없으면 아무것도 쓰지 않는다
export async function grantWidgetAd(ws: { id: string; settings: Record<string, unknown> }, siteId: string, contactId: string, on: boolean, ua: string): Promise<boolean> {
  if (!on || !(await widgetAdText(ws, siteId))) return false;
  return dbDeps(ws.id, ua, siteId).consent(contactId, "marketing_email", true, "embed", { signed: false });
}
