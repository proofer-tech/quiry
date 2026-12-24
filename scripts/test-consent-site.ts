// 동의 항목 사이트 한정 시험: 두 사이트에 같은 template_key 가 있어도 보낸 사이트 항목에만 기록된다(PostgREST 대역).
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-consent-site.ts
import assert from "node:assert/strict";
process.env.SUPABASE_URL = "http://fake.local"; process.env.SUPABASE_SECRET_KEY = "x";
const items = [
  { id: "a-mkt", workspace_id: "w", widget_id: "A", template_key: "marketing_email", name: "A" }, { id: "a-sms", workspace_id: "w", widget_id: "A", template_key: "marketing_sms", name: "A" },
  { id: "b-mkt", workspace_id: "w", widget_id: "B", template_key: "marketing_email", name: "B" }, { id: "b-sms", workspace_id: "w", widget_id: "B", template_key: "marketing_sms", name: "B" },
];
const grants: string[] = [];
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(u));
  if (url.pathname.endsWith("/rpc/cmd_consent")) { grants.push(JSON.parse(String(init?.body)).p_args.item_id); return json({ status: "granted" }); }
  if (url.pathname.endsWith("/consent_texts")) return json([{ id: "t1", published_at: "2020-01-01T00:00:00Z", effective_on: "2020-01-01", seq: 1, version: "1", body: "" }]);
  if (url.pathname.endsWith("/consent_items")) {
    let rows = items;
    for (const [k, v] of url.searchParams) { const m = /^eq\.(.*)$/.exec(v); if (m) rows = rows.filter((r) => (r as Record<string, string>)[k] === m[1]); }
    return json(rows[0] ?? null);
  }
  return json([]);
}) as typeof fetch;
(async () => {
  const { consentItemByKey } = await import("../src/lib/collect");
  const { recordConsents } = await import("../src/lib/form-submit");
  assert.equal((await consentItemByKey("w", "marketing", "A"))?.id, "a-mkt");
  assert.equal((await consentItemByKey("w", "marketing_email", "B"))?.id, "b-mkt");
  const q = [{ key: "ad", kind: "consent", label: "", required: false, hidden: false, options: [], consent: { item_id: "b-mkt", channels: ["mail", "sms"] } }];
  await recordConsents("w", "c1", q as never, { ad: ["ok"] }, { form_id: "f", response_id: "r", site_id: "B" });
  assert.deepEqual(grants.sort(), ["b-mkt", "b-sms"]);
  grants.length = 0; // 다른 사이트 항목을 가리킨 질문은 기록하지 않는다
  await recordConsents("w", "c1", q as never, { ad: ["ok"] }, { form_id: "f", response_id: "r", site_id: "A" });
  assert.deepEqual(grants, []);
  console.log("ok");
})().catch((e) => { console.error(e); process.exit(1); });
