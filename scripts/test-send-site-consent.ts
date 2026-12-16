// quiry 센드 광고 동의 거르기가 보내는 사람의 사이트 항목만 보는지 시험. 가짜 PostgREST 서버로 조회 조건을 확인한다.
// 실행: NODE_OPTIONS=--conditions=react-server npx tsx scripts/test-send-site-consent.ts
import assert from "node:assert/strict";
import http from "node:http";

const A = "aaaaaaaa-0000-4000-8000-000000000001", B = "bbbbbbbb-0000-4000-8000-000000000002";
const MK_A = "a1000000-0000-4000-8000-000000000001", MK_B = "b1000000-0000-4000-8000-000000000002";
const C1 = "c1000000-0000-4000-8000-000000000001", C2 = "c2000000-0000-4000-8000-000000000002";
// 고객 1은 사이트 A 에만, 고객 2는 사이트 B 에만 광고 동의가 있다
const items: Record<string, { id: string; template_key: string }[]> = { [A]: [{ id: MK_A, template_key: "marketing_email" }], [B]: [{ id: MK_B, template_key: "marketing_email" }] };
const granted: Record<string, string> = { [MK_A]: C1, [MK_B]: C2 };
const srv = http.createServer((req, res) => {
  const u = new URL(req.url!, "http://x");
  let rows: unknown[] = [];
  if (u.pathname.endsWith("/consent_items")) { const w = (u.searchParams.get("widget_id") ?? "").replace("eq.", ""); rows = items[w] ?? []; }
  else if (u.pathname.endsWith("/consents")) {
    const inItems = (u.searchParams.get("item_id") ?? "").replace(/^in\.\(|\)$/g, "").split(",");
    rows = inItems.filter((i) => granted[i]).map((i) => ({ contact_id: granted[i], item_id: i }));
  }
  res.setHeader("content-type", "application/json"); res.end(JSON.stringify(rows));
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
process.env.SUPABASE_SECRET_KEY = "test";
const { consentFilter } = await import("../src/lib/send-audience");
const noon = new Date("2026-01-01T03:00:00Z");
const ws = "dddddddd-0000-4000-8000-000000000003";
const a = await consentFilter(ws, [C1, C2], { purpose: "ad", at: noon, siteId: A });
assert.deepEqual(a.ids, [C1], "사이트 A 의 동의만 센다");
assert.equal(a.excluded.marketing, 1, "빠지는 수도 사이트 A 기준이다");
const b = await consentFilter(ws, [C1, C2], { purpose: "ad", at: noon, siteId: B });
assert.deepEqual(b.ids, [C2], "사이트 B 에서는 고객 2만 남는다");
srv.close();
console.log("send-site-consent ok");
