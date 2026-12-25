// 결제 내역 한 줄. payments 행 하나가 정확히 한 줄이 된다(kind 로 구분하고 두 번 읽어 합치지 않는다).
export type PayRow = { kind: string; amount: number; status: string; paid_at: string | null; created_at: string; pack_items?: { pack: string; price: number }[] | null };
export type HistoryLine = { kind: "subscription" | "pack" | "app_pack"; amount: number; status: string; at: string; items: { pack: string; price: number }[] };

// 최근 순 limit 건. kind 가 subscription 이면 Business+ 요금, app_pack 이면 개별팩 요금, 그 밖은 크레딧 충전이다.
export function historyLines(rows: PayRow[], limit = 10): HistoryLine[] {
  return rows
    .map((p): HistoryLine => ({ kind: p.kind === "subscription" ? "subscription" : p.kind === "app_pack" ? "app_pack" : "pack", amount: p.amount, status: p.status, at: p.paid_at ?? p.created_at, items: p.pack_items ?? [] }))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, limit);
}
