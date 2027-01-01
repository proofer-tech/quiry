import "server-only";
import { cache } from "react";
import { baseUrl } from "./base-url";
import { QUIRY_LEGAL_ITEMS, type LegalDoc } from "./legal";

// quiry 자신의 약관 시행 판은 고객사와 같은 공개 API(GET /api/v1/terms/<항목 id>)로 판정한다. DB 를 직접 읽지 않는다.
export type Now = { text: { id: string; version: string }; date: string; effective: string };

// 응답이 없을 때 화면이 멈추지 않게 하는 상한. 세 호출은 동시에 나가므로 화면이 기다리는 시간도 이만큼이다
export const TERMS_TIMEOUT_MS = 3000;

async function current(itemId: string): Promise<Now | null> {
  const r = await fetch(`${baseUrl()}/api/v1/terms/${itemId}`, { cache: "no-store", signal: AbortSignal.timeout(TERMS_TIMEOUT_MS) });
  if (r.status === 404) return null; // 발행한 판이 없음 = 초안
  if (!r.ok) throw new Error(`terms api ${r.status}`); // 판정 실패를 초안으로 오해하지 않는다(가입 동의 기록이 빠질 수 있음)
  const c = ((await r.json()) as { current: { text_id: string; version: string; effective_on: string; posted_on: string } | null }).current;
  return c && { text: { id: c.text_id, version: c.version }, date: c.posted_on, effective: c.effective_on };
}

// 문서별 지금 시행 중인 버전(없으면 null = 초안). 한 요청 안에서는 한 번만 읽는다.
// ponytail: 요청마다 공개 API 호출 3회. 트래픽이 늘면 짧은 TTL 메모리 캐시
export const legalNow = cache(async (): Promise<Record<LegalDoc, Now | null>> => {
  const [terms, dpa, privacy] = await Promise.all([current(QUIRY_LEGAL_ITEMS.terms), current(QUIRY_LEGAL_ITEMS.dpa), current(QUIRY_LEGAL_ITEMS.privacy)]);
  return { terms, dpa, privacy };
});
// 화면용 읽기. 판정에 실패하면 던지지 않고 null(알 수 없음, 초안과 다르다)을 돌려줘서 화면이 500 이 되지 않게 한다.
// 동의를 기록하는 쪽은 이것을 쓰지 말고 legalNow 를 읽는다(실패를 던진다)
export async function legalNowForScreen(): Promise<Record<LegalDoc, Now | null> | null> {
  try { return await legalNow(); } catch (e) {
    if ((e as { digest?: string }).digest) throw e; // Next 가 동적 화면을 알아내려고 던지는 오류(digest 가 있다)는 그대로 보낸다
    console.error("terms_api_failed", { error: String(e) });
    return null;
  }
}
// 화면에 약관 링크와 안내를 보일지. 알 수 없으면 보이는 쪽으로 둔다(처리방침 링크가 빠지지 않게)
async function shown(doc: LegalDoc) {
  const now = await legalNowForScreen();
  return !now || !!now[doc];
}
export const termsOn = () => shown("terms");
export const privacyOn = () => shown("privacy");
