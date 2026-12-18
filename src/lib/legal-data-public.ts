import "server-only";
import { cache } from "react";
import { baseUrl } from "./base-url";
import { QUIRY_LEGAL_ITEMS, type LegalDoc } from "./legal";

// quiry 자신의 약관 시행 판은 고객사와 같은 공개 API(GET /api/v1/terms/<항목 id>)로 판정한다. DB 를 직접 읽지 않는다.
export type Now = { text: { id: string; version: string }; date: string; effective: string };

async function current(itemId: string): Promise<Now | null> {
  const r = await fetch(`${baseUrl()}/api/v1/terms/${itemId}`, { cache: "no-store" });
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
export const termsOn = async () => !!(await legalNow()).terms;
export const privacyOn = async () => !!(await legalNow()).privacy;
