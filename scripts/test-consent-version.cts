// 동의 문구 버전 선택: 기록(가입, 폼, 위젯/코어)과 화면이 시행 중인 버전을 쓰는지(db 는 메모리 대역).
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-consent-version.cts
const assert = require("node:assert/strict");
const calls: any[] = [];
const day = (n: number) => new Date(Date.now() + 9 * 3600_000 + n * 86400_000).toISOString().slice(0, 10); // 한국 날짜 기준 n일 뒤
const tx = (item: string, id: string, n: number, body = id) => ({ workspace_id: "ws", item_id: item, id, effective_on: day(n), seq: 1, version: id, body, published_at: "2020-01-01T00:00:00Z" });
const items: any[] = [{ id: "11111111-1111-1111-1111-111111111111", workspace_id: "ws", widget_id: "s1", template_key: "marketing_email", name: "메일" }, { id: "22222222-2222-2222-2222-222222222222", workspace_id: "ws", widget_id: "s1", template_key: "privacy", name: "개인정보" }];
// 메일: 시행 중 1개 + 예정 2개 / 개인정보: 예정만 2개(늦은 것을 먼저 넣는다)
const texts = [tx(items[0].id, "m-cur", -30), tx(items[0].id, "m-up1", 10), tx(items[0].id, "m-up2", 20), tx(items[1].id, "p-up2", 20), tx(items[1].id, "p-up1", 10)];
function q(table: string) {
  const f: [string, any][] = [];
  const b: any = { select: () => b, eq: (k: string, v: any) => { f.push([k, v]); return b; }, not: () => b, order: () => b, limit: () => b,
    maybeSingle: () => Promise.resolve({ data: items.find((r) => f.every(([k, v]) => r[k] === v)) ?? null, error: null }),
    then: (a: any, c: any) => Promise.resolve({ data: table == "consent_texts" ? texts.filter((r) => f.every(([k, v]) => (r as any)[k] === v)) : [], error: null }).then(a, c) };
  return b;
}
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
require.cache[dbPath]!.exports = { db: () => ({ from: q }), must: (r: any) => r.data, rpc: async (fn: string, a: any) => { calls.push([fn, a]); return {}; } };
(async () => {
  const { dbDeps, shownText } = require("../src/lib/collect");
  const { recordConsents } = require("../src/lib/form-submit");
  const { widgetAdText } = require("../src/lib/widget-ad");
  const { kstToday } = require("../src/lib/term-public");
  const [mail, priv] = [items[0].id, items[1].id];
  const rec = () => calls.splice(0).map((c) => c[1].p_args.text_id);
  // 가입, 위젯, 코어(수집 API) 경로: 시행 중 / 예정만
  const d = dbDeps("ws", "ua", "s1");
  await d.consent("c1", "marketing", true, "embed", { signed: false }); await d.consent("c1", "privacy", true, "api", { signed: true });
  assert.deepEqual(rec(), ["m-cur", "p-up1"]);
  // 폼 경로
  const qs = [{ key: "ad", kind: "consent", label: "", required: false, hidden: false, options: [], consent: { item_id: mail } }, { key: "pv", kind: "consent", label: "", required: false, hidden: false, options: [], consent: { item_id: priv } }];
  await recordConsents("ws", "c1", qs, { ad: ["ok"], pv: ["ok"] }, { form_id: "f", response_id: "r", site_id: "s1" });
  assert.deepEqual(rec(), ["m-cur", "p-up1"]);
  // 화면: 위젯 광고와 폼 페이지가 같은 함수를 쓰고, 보이는 본문 = 기록되는 버전
  assert.equal(await widgetAdText({ id: "ws", settings: { services: { term: true } } }, "s1"), "m-cur");
  assert.equal((await shownText(mail)).body, "m-cur");
  const page = require("node:fs").readFileSync(__dirname + "/../src/app/form/f/[id]/page.tsx", "utf8");
  assert.match(page, /shownText\(item\)/);
  // 동의 API, MCP(record_consent 가 쓰는 writeConsents + dbDeps): 버전 생략은 시행 중, 과거 occurred_at 은 그 날짜 기준, 명시 버전은 그대로
  const { writeConsents, dbDeps: apiDeps } = require("../src/lib/consent-api");
  const ad = apiDeps(async () => true);
  const w = (e: any) => writeConsents({ ...ad, contact: async () => "c1" }, "ws", "acc", [{ external_id: "u1", item: mail, action: "grant", ...e }], {}).then(() => rec()[0]);
  assert.equal(await w({}), "m-cur");
  assert.equal(await w({ text_version: "m-up1" }), "m-up1");
  assert.equal(await w({ text_version: "m-cur" }), "m-cur");
  assert.equal(await w({ occurred_at: new Date(Date.now() - 86400_000).toISOString() }), "m-cur");
  texts.push(tx(mail, "m-old", -90)); texts[0] = tx(mail, "m-cur", -30);
  assert.equal(await w({ occurred_at: new Date(Date.now() - 60 * 86400_000).toISOString() }), "m-old"); // 60일 전에는 m-old 가 시행 중
  assert.equal(await w({ occurred_at: new Date(Date.now() - 120 * 86400_000).toISOString() }), "m-old"); // 첫 시행일 이전이면 가장 빠른 버전
  const i18n = require("node:fs").readFileSync(__dirname + "/../src/lib/i18n.ts", "utf8");
  assert.equal((i18n.match(/mcp\.recordConsent\.description[^\n]*text_version/g) || []).length, 2); // ko, en
  // 한국 자정 경계: UTC 12-24 15:30 = 한국 12-25 00:30
  const t = new Date("2026-12-24T15:30:00Z");
  assert.equal(kstToday(t), "2026-12-25"); assert.notEqual(t.toISOString().slice(0, 10), kstToday(t));
  texts.splice(0, texts.length, { ...tx(mail, "e-old", 0), effective_on: "2026-12-01" }, { ...tx(mail, "e-new", 0), effective_on: "2026-12-25" });
  assert.equal((await shownText(mail, kstToday(t))).id, "e-new"); // 한국 날짜로는 시행일 당일
  assert.equal((await shownText(mail, t.toISOString().slice(0, 10))).id, "e-old"); // UTC 날짜로 계산하면 전 버전
  assert.equal((await shownText(mail, "2026-11-01")).id, "e-old"); // 전부 예정이면 가장 빠른 예정
  console.log("consent version ok");
})().catch((e) => { console.error(e); process.exit(1); });
