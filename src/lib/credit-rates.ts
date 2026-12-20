import "server-only";
import { db, must } from "./db";

// 미터별 현재 단가(credit_rates). 차감 함수(consume_credit)와 같게 effective_from 이 지금 이전인 행 중 가장 늦은 것을 읽는다. 60초 캐시.
// ponytail: 프로세스마다 60초 지연. 읽기에 실패하면 이전 값으로 계속하고 처음이면 빈 표라 표기가 숨겨진다(숫자를 코드에 두지 않는다).
export type CreditRates = Record<string, number>;
let cache: CreditRates = {}, at = 0, inflight: Promise<void> | null = null;
export async function loadCreditRates(): Promise<CreditRates> {
  if (Date.now() - at >= 60_000) {
    await (inflight ??= (async () => {
      try {
        const rows = must(await db().from("credit_rates").select("meter,rate,effective_from").lte("effective_from", new Date().toISOString())) as { meter: string; rate: number; effective_from: string }[];
        const t: CreditRates = {}, from: Record<string, string> = {};
        for (const r of rows) if (!(r.meter in t) || r.effective_from > from[r.meter]) { t[r.meter] = r.rate; from[r.meter] = r.effective_from; }
        cache = t; at = Date.now();
      } catch { at = Date.now() - 50_000; } finally { inflight = null; }
    })());
  }
  return cache;
}
