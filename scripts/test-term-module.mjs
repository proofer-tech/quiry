// 약관 모듈 검증(가짜 DOM, 브라우저 불필요): node scripts/test-term-module.mjs
import fs from "node:fs"; import vm from "node:vm"; import assert from "node:assert";
const read = (n) => fs.readFileSync(new URL("../public/" + n, import.meta.url), "utf8");
function env(mods) {
  const loaded = [], head = { append: (e) => loaded.push(e.src) }, listeners = {}, G = { beacons: [] };
  const el = () => { const e = { style: {}, children: [], appendChild(c) { e.children.push(c); }, remove() { e.gone = 1; }, attachShadow: () => ({ innerHTML: "", querySelector: () => ({ appendChild() {}, focus() {}, set onclick(v) {} }) }), getAttribute: (k) => e.attrs?.[k], addEventListener() {}, focus() {} }; return e; };
  const s = { src: "https://quiry.me/core.js", getAttribute: (k) => ({ "data-workspace": "ws1", "data-modules": mods }[k]) ?? null };
  const doc = { currentScript: s, head, referrer: "", body: Object.assign(el(), { style: {} }), documentElement: {}, createElement: el, querySelector: () => null, querySelectorAll: () => [], addEventListener: (k, f) => (listeners[k] = f), removeEventListener() {}, activeElement: null };
  const win = { localStorage: { getItem: () => null, setItem() {} }, crypto: { randomUUID: () => "a-b" }, addEventListener() {}, removeEventListener() {}, location: { href: "https://x.com/", search: "", pathname: "/", hash: "" }, history: { replaceState() {} }, URL, URLSearchParams, Proxy, console, setTimeout, clearTimeout, MutationObserver: class { observe() {} } };
  win.window = win; win.document = doc;
  const ctx = vm.createContext(Object.assign(win, { navigator: { language: "ko", sendBeacon: (u, b) => G.beacons.push([u, JSON.parse(b)]) }, location: win.location, URL, URLSearchParams, Proxy, console, setTimeout, clearTimeout, Date, JSON, Object }));
  return { G, ctx, loaded, doc, listeners, win };
}
// 1) data-modules 에 term 이 없으면 term.js 를 안 부른다
let e = env("chat,form"); vm.runInContext(read("core.js"), e.ctx);
assert.deepEqual(e.loaded, ["https://quiry.me/m/chat.js", "https://quiry.me/m/form.js"]);
// 2) term 이 있으면 부른다
e = env("form,term"); vm.runInContext(read("core.js"), e.ctx);
assert.ok(e.loaded.includes("https://quiry.me/m/term.js"));
// 3) 모듈이 코어보다 먼저 와도, 나중에 와도 등록된다. 방식별 동작
for (const first of ["core", "term"]) {
  e = env("term"); e.doc.currentScript = { src: "https://quiry.me/m/term.js" };
  const T = () => { e.doc.currentScript = { src: "https://quiry.me/m/term.js" }; vm.runInContext(read("m/term.js"), e.ctx); };
  const C = () => { e.doc.currentScript = null; e.doc.querySelector = () => ({ src: "https://quiry.me/core.js", getAttribute: (k) => ({ "data-workspace": "ws1", "data-modules": "term" }[k]) ?? null }); vm.runInContext(read("core.js"), e.ctx); };
  first == "core" ? (C(), T()) : (T(), C());
  const t = e.win.Quiry.term; assert.equal(typeof t.open, "function", first);
  t.open("with-cto-terms", { mode: "page" }); assert.equal(e.win.location.href, "https://term.quiry.me/ws1/with-cto-terms");
  const host = { children: [], appendChild(c) { this.children.push(c); } };
  assert.equal(typeof t.open("a-b", { mode: "embed", target: host }), "function");
  assert.equal(host.children[0].src, "https://term.quiry.me/ws1/a-b?embed=inline");
  assert.equal(typeof t.open("a-b", { mode: "layer" }), "function");
  e.G.beacons.length = 0; t.consent("privacy", true); t.consent("../x", true); t.consent("privacy", false);
  const cs = e.G.beacons.filter(([, p]) => p.t == "consent");
  assert.deepEqual(cs.map(([u, p]) => [u, p.item, p.on, p.s, p.ws]), [["https://quiry.me/api/widget/collect", "privacy", true, "api", "ws1"], ["https://quiry.me/api/widget/collect", "privacy", false, "api", "ws1"]]);
  t.open("../x", { mode: "page" }); assert.ok(!/\.\./.test(e.win.location.href)); // 잘못된 이름은 무시
}

console.log("term 모듈 통과");
