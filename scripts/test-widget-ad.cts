// 위젯 광고 동의 체크: 약관과 동의가 꺼지면 문구가 없고, 체크하지 않으면 cmd_consent 호출이 없다(db 는 메모리 대역). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-widget-ad.cts
const assert = require("node:assert/strict");
const calls: any[] = [];
const item = { id: "22222222-2222-2222-2222-222222222222", workspace_id: "ws", widget_id: "s1", template_key: "marketing_email", name: "메일" };
function q(table: string) {
  const f: [string, any][] = [];
  const b: any = { select: () => b, eq: (k: string, v: any) => { f.push([k, v]); return b; }, not: () => b, order: () => b, limit: () => b,
    maybeSingle: () => Promise.resolve({ data: f.every(([k, v]) => (item as any)[k] === v) ? item : null, error: null }),
    then: (a: any, c: any) => Promise.resolve({ data: table == "consent_texts" ? [{ id: "tx1", published_at: "2020-01-01T00:00:00Z", effective_on: "2020-01-01", seq: 1, version: "1", body: "광고 수신 문구" }] : [], error: null }).then(a, c) };
  return b;
}
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
require.cache[dbPath]!.exports = { db: () => ({ from: q }), must: (r: any) => r.data, rpc: async (fn: string, a: any) => { calls.push([fn, a]); return {}; } };
(async () => {
  const { widgetAdText, grantWidgetAd } = require("../src/lib/widget-ad");
  const off = { id: "ws", settings: {} }, on = { id: "ws", settings: { services: { term: true } } };
  assert.equal(await widgetAdText(off, "s1"), null); // 약관과 동의가 꺼져 있으면 체크가 보이지 않는다
  assert.equal(await widgetAdText(on, "s1"), "광고 수신 문구");
  assert.equal(await grantWidgetAd(on, "s1", "c1", false, "ua"), false); // 체크하지 않으면 기록이 없다(기본 꺼짐)
  assert.equal(await grantWidgetAd(off, "s1", "c1", true, "ua"), false); // 서비스가 꺼져 있으면 체크해도 기록이 없다
  assert.equal(calls.length, 0);
  assert.equal(await grantWidgetAd(on, "s1", "c1", true, "ua"), true);
  assert.deepEqual(calls.map((c) => [c[0], c[1].p_action, c[1].p_args.contact_id, c[1].p_args.source]), [["cmd_consent", "grant", "c1", "embed"]]);
  // 화면: 체크 기본값은 꺼짐
  const src = require("node:fs").readFileSync(__dirname + "/../src/app/w/[ws]/[widget]/WidgetApp.tsx", "utf8");
  assert.match(src, /useState\(false\); \/\/ 광고 동의는 선택이고 기본 꺼짐/);
  console.log("widget ad ok");
})();
