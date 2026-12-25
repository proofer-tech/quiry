import assert from "node:assert/strict";
import { historyLines, type PayRow } from "../src/lib/pay-history";

const row = (kind: string, at: string, extra: Partial<PayRow> = {}): PayRow => ({ kind, amount: 1000, status: "paid", paid_at: at, created_at: at, ...extra });
// 한 건은 한 줄, kind 별 분류, 최근 순, paid_at 이 없으면 created_at
const items = [{ pack: "chat", price: 19900 }];
const out = historyLines([
  row("subscription", "2026-10-01T00:00:00Z"),
  row("app_pack", "2026-12-01T00:00:00Z", { pack_items: items }),
  row("pack", "2026-11-01T00:00:00Z"),
  { kind: "app_pack", amount: 5, status: "failed", paid_at: null, created_at: "2026-12-20T00:00:00Z" },
]);
assert.deepEqual(out.map((l) => l.kind), ["app_pack", "app_pack", "pack", "subscription"]);
assert.deepEqual(out[0].items, []);
assert.deepEqual(out[1].items, items);
assert.equal(out[0].at, "2026-12-20T00:00:00Z");
// 열 건 상한
assert.equal(historyLines(Array.from({ length: 15 }, (_, i) => row("pack", `2026-12-${String(i + 1).padStart(2, "0")}T00:00:00Z`))).length, 10);
console.log("pay-history ok");
