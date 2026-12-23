// 코어(loader/core.js)가 행동 전에는 아무것도 보내지 않고, 행동 때 방문과 유입을 한 요청에 싣는지 시험한다. 실행: node scripts/test-core-defer.mjs
import vm from "node:vm";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const src = readFileSync(new URL("../loader/core.js", import.meta.url), "utf8");
const sent = [], store = {};
const script = { src: "https://quiry.me/core.js", getAttribute: (n) => ({ "data-workspace": "acme", "data-widget": "main" })[`${n}`] ?? null };
const w = { localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } }, crypto: { randomUUID: () => "11111111-2222-3333-4444-555555555555" } };
const doc = { currentScript: script, referrer: "https://google.com/", head: { append() {} }, createElement: () => ({}), querySelector: () => script };
const sandbox = (search) => {
  sent.length = 0;
  const g = { localStorage: w.localStorage, crypto: w.crypto, document: doc, location: { search, pathname: "/p", hash: "", href: "https://shop.example.com/p" + search }, history: { state: null, replaceState() {} }, navigator: { sendBeacon: (u, b) => { sent.push(JSON.parse(b)); } }, URL, URLSearchParams, Date, JSON, console, setTimeout, clearTimeout, Proxy, Object, Math };
  g.window = g; vm.createContext(g); vm.runInContext(src, g); return g;
};
let g = sandbox("?qlk=AbCdEf123456");
assert.equal(sent.length, 0, "로드만으로는 아무것도 보내지 않는다");
g.Quiry.flush();
assert.equal(sent.length, 1); assert.equal(sent[0].t, "batch");
assert.equal(sent[0].vq.length, 1); assert.equal(sent[0].qlk, "AbCdEf123456,AbCdEf123456");
g.Quiry.flush();
assert.equal(sent.length, 1, "비우고 나면 다시 보내지 않는다");
for (let i = 0; i < 60; i++) { g = sandbox(""); }
g.Quiry.identify({ id: "u1", hash: "x" });
assert.equal(sent.length, 1); assert.equal(sent[0].t, "identify");
assert.equal(sent[0].vq.length, 50, "방문은 최근 50건까지"); assert.ok(!sent[0].qlk);
console.log("PASS core defer");

// data-ref: 있으면 seen 보고에 싣고, 없으면(옛 설치) null
// seen 은 500ms 뒤에 속성을 읽으므로 보고를 받을 때까지 속성을 바꿔 둔다
const seenWith = async (extra, path = "core.js") => {
  const o = script.src, ga = script.getAttribute;
  script.src = "https://quiry.me/" + path; script.getAttribute = (n) => extra[n.replace("data-", "")] ?? ga(n);
  sandbox("");
  await new Promise((r) => setTimeout(r, 700));
  script.src = o; script.getAttribute = ga;
  return sent.find((m) => m.modules);
};
assert.equal((await seenWith({ ref: "llms-chat" })).ref, "llms-chat");
assert.equal((await seenWith({})).ref, null, "data-ref 없으면 null");
assert.equal((await seenWith({}, "w.js")).ref, null, "옛 w.js 도 그대로");
console.log("PASS core ref");
