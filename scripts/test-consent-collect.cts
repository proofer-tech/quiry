// 고객 사이트 동의 체크가 cmd_consent 로만 기록되는지(db 는 메모리 대역). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-consent-collect.cts
const assert = require("node:assert/strict");
const calls: any[] = [];
const items: any[] = [{ id: "11111111-1111-1111-1111-111111111111", workspace_id: "ws", template_key: "privacy", name: "개인정보" }, { id: "22222222-2222-2222-2222-222222222222", workspace_id: "ws", template_key: "marketing_email", name: "메일" }, { id: "33333333-3333-3333-3333-333333333333", workspace_id: "other", template_key: "night_ad", name: "남의 것" }];
function q(table: string) {
  const f: [string, any][] = [];
  const b: any = { select: () => b, eq: (k: string, v: any) => { f.push([k, v]); return b; }, not: () => b, order: () => b, limit: () => b,
    maybeSingle: () => Promise.resolve({ data: items.find((r) => f.every(([k, v]) => r[k] === v)) ?? null, error: null }),
    then: (a: any, c: any) => Promise.resolve({ data: table == "consent_texts" ? [{ id: "tx1", published_at: "2020-01-01T00:00:00Z", effective_on: "2020-01-01", seq: 1, version: "1", body: "" }] : [], error: null }).then(a, c) };
  return b;
}
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
require.cache[dbPath]!.exports = { db: () => ({ from: q }), must: (r: any) => r.data, rpc: async (fn: string, a: any) => { calls.push([fn, a]); return {}; } };
(async () => {
  const { dbDeps } = require("../src/lib/collect");
  const d = dbDeps("ws", "ua");
  assert.equal(await d.consent("c1", "marketing", true, "embed", { signed: false }), true); // 별칭 marketing = marketing_email
  assert.equal(await d.consent("c1", "privacy", false, "api", { signed: true }), true);
  assert.equal(await d.consent("c1", "night_ad", true, "api", { signed: true }), false); // 다른 워크스페이스 항목은 못 찾는다
  assert.equal(await d.consent("c1", "22222222-2222-2222-2222-222222222222", true, "api"), true);
  assert.deepEqual(calls.map((c) => [c[0], c[1].p_action, c[1].p_args.item_id.slice(0, 2), c[1].p_args.source, c[1].p_args.text_id]),
    [["cmd_consent", "grant", "22", "embed", "tx1"], ["cmd_consent", "withdraw", "11", "api", "tx1"], ["cmd_consent", "grant", "22", "api", "tx1"]]);
  console.log("consent collect ok");
})();
