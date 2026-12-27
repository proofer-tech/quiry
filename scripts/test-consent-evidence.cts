// 동의가 들어오는 길(collect, 폼, API와 MCP, 운영자 수기, 수신 거부 링크)마다 meta 에 ip 와 ua 가 남는지, CSV 열과 이력 표지. 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-consent-evidence.cts
const assert = require("node:assert/strict");
const calls: any[] = [];
const IT = "11111111-1111-1111-1111-111111111111";
const items: any[] = [{ id: IT, workspace_id: "ws", template_key: "marketing_email", name: "메일" }];
function q(table: string) {
  const f: [string, any][] = [];
  const b: any = { select: () => b, eq: (k: string, v: any) => { f.push([k, v]); return b; }, not: () => b, order: () => b, limit: () => b,
    maybeSingle: () => Promise.resolve({ data: items.find((r) => f.every(([k, v]) => r[k] === v)) ?? null, error: null }),
    then: (a: any, c: any) => Promise.resolve({ data: table == "consent_texts" ? [{ id: "tx1", effective_on: "2020-01-01", seq: 1, published_at: "2020-01-01T00:00:00Z" }] : [], error: null }).then(a, c) };
  return b;
}
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
require.cache[dbPath]!.exports = { db: () => ({ from: q, rpc: async (fn: string, a: any) => { calls.push([fn, a]); return { error: null }; } }), must: (r: any) => r.data, rpc: async (fn: string, a: any) => { calls.push([fn, a]); return { event_id: 1 }; } };
const hp = require.resolve("next/headers"); require("next/headers");
let hdr = new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1", "user-agent": "UA-customer" });
require.cache[hp]!.exports = { headers: async () => hdr };
const last = () => calls[calls.length - 1];
(async () => {
  const want = (m: any, ua: string) => { assert.equal(m.ip, "203.0.113.7"); assert.equal(m.ua, ua); };
  // 1 코어 collect(embed 와 visitor 도 같은 함수)
  const { dbDeps } = require("../src/lib/collect");
  await dbDeps("ws", "ua").consent("c1", "marketing", true, "embed", { signed: true });
  want(last()[1].p_args.meta, "UA-customer"); assert.equal(last()[1].p_args.meta.signed, true); assert.equal(last()[1].p_args.meta.by, undefined);
  // 2 폼 동의 질문
  const { recordConsents } = require("../src/lib/form-submit");
  await recordConsents("ws", "c1", [{ key: "k", kind: "consent", consent: { item_id: IT } }], { k: ["ok"] }, { form_id: "f", response_id: "r" });
  want(last()[1].p_args.meta, "UA-customer"); assert.equal(last()[1].p_args.meta.form_id, "f");
  // 3 API 와 MCP 가 쓰는 dbDeps.write. 클라이언트가 보낸 ip 는 서버 값이 덮는다
  const { dbDeps: apiDeps } = require("../src/lib/consent-api");
  await apiDeps(async () => true).write("ws", null, "grant", { contact_id: "c1", item_id: IT, meta: { ip: "6.6.6.6", via: "api" } });
  want(last()[1].p_args.meta, "UA-customer"); assert.equal(last()[1].p_args.meta.via, "api");
  // 4 운영자 수기: 운영자 표지와 운영자의 ip, ua
  hdr = new Headers({ "x-real-ip": "198.51.100.9", "user-agent": "UA-operator" });
  const { manualConsent } = require("../src/lib/contact-consent");
  await manualConsent("ws", "acct", { contact_id: "c1", item_id: IT, path: "phone", evidence: "통화", site_id: "s1" });
  const m = last()[1].p_args.meta; assert.equal(m.ip, "198.51.100.9"); assert.equal(m.ua, "UA-operator"); assert.equal(m.by, "operator"); assert.equal(m.site_id, "s1");
  // 5 수신 거부 링크
  hdr = new Headers({ "x-forwarded-for": "203.0.113.7", "user-agent": "UA-mail" });
  const { unsubscribe } = require("../src/lib/send-data");
  assert.equal(await unsubscribe("A".repeat(16), true), true);
  assert.equal(last()[0], "cmd_send_unsub"); want(last()[1].p_meta, "UA-mail");
  // CSV 열: 원문, 해시, ip, ua, 입력한 사람, 되돌림 표시, 날짜 열
  const { consentCsv } = require("../src/lib/contact-consent");
  const v = { notices: [], events: [
    { id: 2, item: "메일", kind: "granted", source: "manual", meta: { path: "phone", evidence: "통화", ip: "198.51.100.9", ua: "UA-operator", by: "operator" }, occurred_at: "t", version: "v1", note: null, body: "문구, 원문", sha: "abc", undone_at: "u" },
    { id: 1, item: "메일", kind: "granted", source: "api", meta: { ip: "203.0.113.7", ua: "UA-customer", path: "가입 화면", evidence: "체크박스", subject_ip: "2001:db8::1", via: "api" }, occurred_at: "t", version: "v1", note: null, body: "문구, 원문", sha: "abc" },
  ] };
  const lines = consentCsv(v, ["at", "item", "kind", "source", "version", "note", "path", "evidence", "body", "sha", "ip", "ua", "actor", "subject_ip", "undone", "date_column"], "되돌림", "거부 그대로").trim().split("\r\n");
  assert.ok(lines[1].endsWith(',"문구, 원문",abc,198.51.100.9,UA-operator,operator,,되돌림,'), lines[1]);
  assert.ok(lines[2].includes(",가입 화면,체크박스,"), lines[2]);
  assert.ok(lines[2].endsWith(',"문구, 원문",abc,203.0.113.7,UA-customer,customer,2001:db8::1,,'), lines[2]);
  console.log("consent evidence ok");
})().catch((e) => { console.error(e); process.exit(1); });
