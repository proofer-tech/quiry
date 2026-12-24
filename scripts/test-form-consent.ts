// 폼 약관과 동의 질문 시험(DB 불필요, PostgREST 를 가짜로 바꾼다). 필수 불가는 DB 쪽 check 와 cmd_form_save 도 막는다(마이그레이션 20261214120000).
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-form-consent.ts
import assert from "node:assert/strict";
process.env.SUPABASE_URL = "http://fake.local"; process.env.SUPABASE_SECRET_KEY = "x";
const calls: { url: string; body?: unknown }[] = [];
const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
  const url = String(u); const body = init?.body ? JSON.parse(String(init.body)) : undefined; calls.push({ url, body });
  if (url.includes("/rpc/cmd_consent")) return json({ status: "granted" });
  if (url.includes("consent_items")) { const night = url.includes("night_ad"), sms = url.includes("marketing_sms"); return json(night ? { id: "n1", template_key: "night_ad" } : sms ? { id: "s1", name: "sms", template_key: "marketing_sms" } : { id: "m1", template_key: "marketing_email" }); }
  if (url.includes("consent_texts")) return json([{ id: "t-" + calls.length, published_at: "2020-01-01T00:00:00Z", effective_on: "2020-01-01", seq: 1, version: "1", body: "" }]);
  return json([]);
}) as typeof fetch;

(async () => {
  const { validateAnswers, recordConsents } = await import("../src/lib/form-submit");
  const base = { label: "광고", required: false, hidden: false, options: [] };
  const mk = (night: boolean) => [{ ...base, key: "ad", kind: "consent", consent: { item_id: "m1", channels: ["mail", "sms"] as ("mail" | "sms")[], night } }];
  // 체크 안 하면 답이 없다. 필수여도(방어) 거절하지 않는다
  assert.deepEqual(validateAnswers([{ ...mk(false)[0], required: true }], {}), {});
  assert.deepEqual(validateAnswers(mk(false), { ad: ["ok"] }), { ad: ["ok"] });
  // 야간 체크는 설정이 켜진 질문에서만, 광고 동의(ok) 없이는 못 받는다
  assert.deepEqual(validateAnswers(mk(false), { ad: ["ok", "night"] }), { ad: ["ok"] });
  assert.deepEqual(validateAnswers(mk(true), { ad: ["ok", "night"] }), { ad: ["ok", "night"] });
  assert.deepEqual(validateAnswers(mk(true), { ad: ["night"] }), {});
  // 숨긴 동의 질문은 값을 보내도 받지 않는다
  assert.deepEqual(validateAnswers([{ ...mk(true)[0], hidden: true }], { ad: ["ok"] }), {});
  // 기록: 마케팅 항목 + 문자 채널 + 야간 = cmd_consent grant 3번, 모두 source form
  await recordConsents("w1", "c1", mk(true) as never, { ad: ["ok", "night"] }, { form_id: "f1", response_id: "r1" });
  const g = calls.filter((c) => c.url.includes("/rpc/cmd_consent")).map((c) => c.body as { p_action: string; p_args: { item_id: string; source: string } });
  assert.deepEqual(g.map((x) => x.p_args.item_id).sort(), ["m1", "n1", "s1"]);
  assert.ok(g.every((x) => x.p_action === "grant" && x.p_args.source === "form"));
  // 체크 안 한 답은 기록 없음
  calls.length = 0;
  await recordConsents("w1", "c1", mk(true) as never, {}, { form_id: "f1", response_id: "r1" });
  assert.equal(calls.filter((c) => c.url.includes("/rpc/cmd_consent")).length, 0);
  console.log("ok");
})().catch((e) => { console.error(e); process.exit(1); });
