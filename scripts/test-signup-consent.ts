// 가입 동의(grant) 시험: 출처가 서비스 주소(baseUrl)이고, runCollect 가 false 면 계정 id 만 오류 로그에 남고(이메일 없음) 가입은 막지 않으며,
// identify 가 계정 id 와 계정 이메일로 고객을 만든다(DB 자리에 메모리 대역, DB 쪽은 test-signup-contact.sh). 깨지면 exit 1.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-signup-consent.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { CollectDeps } from "../src/lib/collect";
import { QUIRY_LEGAL_ITEMS } from "../src/lib/legal";

process.env.SUPABASE_URL = "http://127.0.0.1:9"; process.env.SUPABASE_SECRET_KEY = "x"; // 운영 DB 에 닿지 않는다(닫힌 포트라 기록이 실패한다)
process.env.PUBLIC_BASE_URL = "https://preview.quiry.me/some/path";
const { sendGrant, recordSignupConsent } = await import("../src/lib/legal-data");

const src = readFileSync("src/lib/legal-data.ts", "utf8");
assert.ok(!src.includes("quiry.app"), "하드코딩된 quiry.app 기본값이 없다");

const s = { workspace_id: "ws-quiry", identity_secret: "sec" };
const acct = "11111111-2222-3333-4444-555555555555", email = "Member@Example.com";
function fake(consentOk: boolean) {
  const seen = { identify: [] as { id: string; email: string | null }[], consent: [] as [string, string, boolean, string][] };
  const d: CollectDeps = {
    async visitor() { return { deviceId: "dev1", contactId: "c1" }; },
    async identify(_dev, u) { seen.identify.push({ id: u.id, email: u.email }); return "c1"; },
    async attribute() {}, async visit() {},
    async consent(id, item, on, source) { seen.consent.push([id, item, on, source]); return consentOk; },
  };
  return { d, seen };
}
const logs: unknown[][] = [];
const log = (...x: unknown[]) => { logs.push(x); };

// 성공: 출처 허용(baseUrl 의 origin), identify 에 계정 id 와 정규화한 이메일, 두 약관 동의, 로그 없음
{
  const { d, seen } = fake(true);
  await sendGrant(d, s, acct, { email, name: "회원" }, ["terms", "dpa"], log);
  assert.deepEqual(seen.identify, [{ id: acct, email: "member@example.com" }, { id: acct, email: null }, { id: acct, email: null }]);
  assert.deepEqual(seen.consent, [["c1", QUIRY_LEGAL_ITEMS.terms, true, "api"], ["c1", QUIRY_LEGAL_ITEMS.dpa, true, "api"]]);
  assert.equal(logs.length, 0);
}
// 실패: runCollect 가 false(항목 없음) -> 문서마다 오류 로그, 계정 id 만 있고 이메일은 없다. 던지지 않는다
{
  const { d } = fake(false);
  await sendGrant(d, s, acct, { email, name: "회원" }, ["terms", "dpa"], log);
  assert.deepEqual(logs, [["signup_consent_failed", { accountId: acct, step: "terms" }], ["signup_consent_failed", { accountId: acct, step: "dpa" }]]);
  assert.ok(!JSON.stringify(logs).toLowerCase().includes("example.com"));
}
// 실패: identify 도 false(방문자 없음) -> identify 단계 로그
{
  logs.length = 0;
  const { d } = fake(true);
  d.visitor = async () => null;
  await sendGrant(d, s, acct, { email, name: null }, ["terms"], log);
  assert.deepEqual(logs.map((x) => (x[1] as { step: string }).step), ["identify", "terms"]);
}
// 가입 경로: 기록이 던져도(여기서는 DB 연결 실패) recordSignupConsent 는 성공하고 계정 id 만 남긴다
{
  const err = console.error, out: unknown[][] = [];
  console.error = (...x: unknown[]) => { out.push(x); };
  try { await recordSignupConsent(acct); } finally { console.error = err; }
  assert.deepEqual(out, [["signup_consent_failed", { accountId: acct, step: "throw" }]]);
}
console.log("signup consent ok");
