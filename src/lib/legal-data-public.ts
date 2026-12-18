import "server-only";
import { db, must } from "./db";
import { TEXT_COLS } from "./term-public";
import type { LegalText } from "./legal-edition";

// quiry 자신의 약관 항목에서 배포한 버전을 읽는다. 매 요청마다 읽고 캐시하지 않는다. deploy_note 는 읽지 않는다(TEXT_COLS).
export async function loadLegalTexts(itemId: string): Promise<LegalText[]> {
  return must(await db().from("consent_texts").select(`${TEXT_COLS},posted_on`).eq("item_id", itemId).not("published_at", "is", null)) as LegalText[];
}
