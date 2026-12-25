import { db, must } from "./db";

type Row = { card_name: string | null; card_mask: string | null };
export type CardSummary = { name: string | null; mask: string | null } | null;

// 등록 카드 요약. 컬럼을 card_name, card_mask 로 한정해 enc_bill 이 읽히지 않는다. 소유자가 아니거나 카드가 없으면 null.
export async function readCardSummaryFor(isOwner: boolean, ws: string, read?: (ws: string) => Promise<Row | null>): Promise<CardSummary> {
  if (!isOwner) return null;
  const r = await (read ?? (async (w) => must(await db().from("workspace_billing_cards").select("card_name,card_mask").eq("workspace_id", w).maybeSingle()) as Row | null))(ws).catch(() => null);
  return r ? { name: r.card_name, mask: r.card_mask } : null;
}
