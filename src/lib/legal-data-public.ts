import "server-only";
import { cache } from "react";
import { db, must } from "./db";
import { TEXT_COLS, kstToday } from "./term-public";
import { QUIRY_LEGAL_ITEMS, type LegalDoc } from "./legal";
import { pickEdition, type Edition, type LegalText } from "./legal-edition";

// quiry 자신의 약관 항목에서 배포한 버전을 읽는다. 매 요청마다 읽고 캐시하지 않는다. deploy_note 는 읽지 않는다(TEXT_COLS).
export async function loadLegalTexts(itemId: string): Promise<LegalText[]> {
  return must(await db().from("consent_texts").select(`${TEXT_COLS},posted_on`).eq("item_id", itemId).not("published_at", "is", null)) as LegalText[];
}

// 문서별 지금 시행 중인 버전(없으면 null = 초안). 한 요청 안에서는 한 번만 읽는다.
// ponytail: 요청마다 쿼리 1회. 트래픽이 늘면 짧은 TTL 메모리 캐시
export const legalNow = cache(async (): Promise<Record<LegalDoc, Edition | null>> => {
  const ids = Object.values(QUIRY_LEGAL_ITEMS);
  const rows = must(await db().from("consent_texts").select(`item_id,${TEXT_COLS},posted_on`).in("item_id", ids).not("published_at", "is", null)) as (LegalText & { item_id: string })[];
  const today = kstToday(new Date());
  const cur = (doc: LegalDoc) => pickEdition(rows.filter((r) => r.item_id === QUIRY_LEGAL_ITEMS[doc]), today).list.find((e) => e.state === "current") ?? null;
  return { terms: cur("terms"), dpa: cur("dpa"), privacy: cur("privacy") };
});
export const termsOn = async () => !!(await legalNow()).terms;
export const privacyOn = async () => !!(await legalNow()).privacy;
