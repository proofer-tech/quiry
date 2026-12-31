// data-page-query="false": 콰이어리로 나가는 페이지 주소에 쿼리와 해시가 없는지, 끄면 전과 같은지 시험한다.
// 새 코어(core.js), 이전 코어(w.js, m.js), 이전 버전과 섞인 경우를 모두 돈다. 실행: node scripts/test-page-query.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { JSDOM, VirtualConsole } from "jsdom";
const root = new URL("../", import.meta.url);
const now = Object.fromEntries(["core", "chat", "form", "term", "m"].map((n) => [n, readFileSync(new URL(`loader/${n}.js`, root), "utf8")]));
const BASE = "https://quiry.me", FORM = "https://form.quiry.me", ID = "11111111-1111-1111-1111-111111111111";
const CLEAN = "https://shop.example/compatibility", SECRET = /1990-01-01|TOK|frag|SEARCH/;
const URL_ = `${CLEAN}?a=1&da=1990-01-01&t=TOK#frag`, REF = "https://google.example/find?q=SEARCH";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// 코어 태그가 있는 페이지를 열고 코드를 순서대로 실행한다. 나간 요청과 만든 요소를 모두 모은다
async function page({ src = now, path = "core.js", attrs = {}, url = URL_, order = ["core", "chat", "form", "term"], removeTag = false, store } = {}) {
  const errors = [], vc = new VirtualConsole();
  vc.on("jsdomError", (e) => { if (!/not implemented/i.test(e.message)) errors.push(e); }); vc.on("error", (e) => errors.push(e));
  const dom = new JSDOM("<!doctype html><body><button id=b>x</button><div id=e></div></body>", { url, referrer: REF, runScripts: "outside-only", virtualConsole: vc });
  const w = dom.window, d = w.document, sent = [], links = [];
  if (store) w.localStorage.setItem("quiry:acme", JSON.stringify(store));
  w.navigator.sendBeacon = (u, b) => { sent.push({ via: "beacon", u, body: JSON.parse(b) }); return true; };
  w.fetch = (u, o = {}) => {
    sent.push({ via: "fetch", u: String(u), o, body: o.body ? JSON.parse(o.body) : null });
    return Promise.resolve({ json: async () => (/consent-items/.test(u) ? { items: [{ key: "ad", name: "ad" }] } : /claim/.test(u) ? { code: "123456", url: BASE + "/claim/x" } : {}), text: async () => "" });
  };
  w.HTMLAnchorElement.prototype.click = function () { links.push(this); };
  const tag = d.createElement("script");
  for (const [k, v] of Object.entries({ "data-workspace": "acme", "data-widget": "main", ...attrs })) tag.setAttribute(k, v);
  tag.setAttribute("src", `${BASE}/${path}`); d.body.append(tag);
  let cur = null; Object.defineProperty(d, "currentScript", { get: () => cur });
  for (const n of order) {
    if (n === "core") cur = tag; else { cur = d.createElement("script"); cur.src = `${BASE}/${n === "m" ? "" : "m/"}${n}.js`; }
    w.eval(src[n]); cur = null;
    if (n === "core" && removeTag) tag.remove();
  }
  await wait(5);
  // 위젯 iframe 이 준비됐다고 알리고 받은 메시지를 모은다
  const chat = () => {
    const f = d.querySelector("[data-quiry]").shadowRoot.querySelector("iframe"), got = [];
    f.contentWindow.postMessage = (m) => got.push(m);
    w.dispatchEvent(new w.MessageEvent("message", { data: { quiry: true, type: "ready" }, origin: BASE, source: f.contentWindow }));
    return { f, got };
  };
  const forms = () => {
    const out = {};
    for (const mode of ["modal", "layer", "embed"]) {
      const close = w.Quiry.form.open(ID, { mode, target: "#e" });
      const box = mode === "embed" ? d.querySelector("#e") : [...d.body.children].filter((x) => x.shadowRoot && !x.hasAttribute("data-quiry")).at(-1).shadowRoot;
      out[mode] = { src: box.querySelector("iframe").src, rp: box.querySelector("iframe").referrerPolicy, css: box.querySelector("link")?.getAttribute("referrerpolicy") };
      close();
    }
    return out;
  };
  return { w, d, sent, links, errors, chat, forms };
}
const vqOf = (p) => p.sent.filter((s) => /collect$/.test(s.u)).flatMap((s) => s.body.vq ?? []);
const siteOf = (src) => new URL(src).searchParams.get("site");
const ON = { "data-page-query": "false" };

for (const path of ["core.js", "w.js"]) {
  // 켬
  let p = await page({ path, attrs: ON, store: { a: "k", vq: [[CLEAN + "?t=TOK", REF, 1]] } });
  p.w.Quiry.open(); const c = p.chat();
  const open = c.got.find((m) => m.type === "open");
  assert.equal(open.page_url, CLEAN); assert.equal(c.f.referrerPolicy, "strict-origin");
  p.w.Quiry.identify({ id: "u" });
  assert.deepEqual(vqOf(p).map((v) => v.slice(0, 2)), [[CLEAN, "https://google.example/find"], [CLEAN, "https://google.example/find"]], "켜기 전에 담긴 방문도 자른다");
  const fo = p.forms();
  for (const m of ["modal", "layer", "embed"]) { assert.equal(siteOf(fo[m].src), CLEAN, m); assert.equal(fo[m].rp, "strict-origin", m); assert.ok(fo[m].src.startsWith(`${FORM}/f/${ID}?embed=${{ modal: "1", layer: "layer", embed: "inline" }[m]}&`)); }
  assert.equal(fo.modal.css, "strict-origin");
  p.w.Quiry.form.open(ID, { mode: "page", values: { a: 1 } }); p.w.Quiry.term.open("terms", { mode: "page" });
  assert.deepEqual(p.links.map((a) => [a.href, a.referrerPolicy]), [[`${FORM}/f/${ID}#v=%7B%22a%22%3A1%7D`, "strict-origin"], ["https://term.quiry.me/acme/terms", "strict-origin"]]);
  await wait(600);
  assert.ok(p.sent.some((s) => /seen$/.test(s.u)));
  assert.ok(p.sent.every((s) => s.via === "fetch" && s.o.referrerPolicy === "strict-origin"), "Referer 정책이 없는 요청이 없다");
  for (const e of p.d.head.querySelectorAll("script")) assert.equal(e.referrerPolicy, "strict-origin");
  assert.doesNotMatch(JSON.stringify([p.sent, c.got, fo]), SECRET); assert.deepEqual(p.errors, []);

  // 끔: 속성이 없거나 값이 "false" 가 아니면 전과 같다
  for (const attrs of [{}, { "data-page-query": "true" }, { "data-page-query": "" }]) {
    p = await page({ path, attrs }); p.w.Quiry.open(); const g = p.chat();
    assert.equal(g.got.find((m) => m.type === "open").page_url, URL_); assert.equal(g.f.referrerPolicy, "");
    p.w.Quiry.identify({ id: "u" });
    assert.deepEqual(vqOf(p)[0].slice(0, 2), [URL_.split("#")[0], REF]);
    const f = p.forms(); for (const m in f) { assert.equal(siteOf(f[m].src), URL_.split("#")[0]); assert.equal(f[m].rp, ""); }
    assert.equal(p.sent.find((s) => /collect$/.test(s.u)).via, "beacon"); assert.deepEqual(p.links, []); assert.deepEqual(p.errors, []);
  }

  // 켠 채 qlk, quiry_open, quiry_key: 주소에서 지우고, 유입을 기억하고, 대화를 연다
  p = await page({ path, attrs: ON, url: `${CLEAN}?da=1990-01-01&qlk=CLICK1&quiry_open=conv1&quiry_key=key1` });
  assert.equal(p.w.location.href, `${CLEAN}?da=1990-01-01`, "사이트가 쓰는 쿼리는 주소창에 남는다"); assert.equal(p.w.Quiry.k, "CLICK1,CLICK1");
  const o = p.chat().got.find((m) => m.type === "open");
  assert.deepEqual([o.conversation_id, o.key, o.page_url], ["conv1", "key1", CLEAN]);
  p.w.Quiry.flush(); assert.equal(p.sent.find((s) => /collect$/.test(s.u)).body.qlk, "CLICK1,CLICK1");
  assert.match(p.forms().modal.src, /&k=CLICK1,CLICK1/);
  console.log(`PASS page query ${path}`);
}

// 태그 관리 도구가 코어 태그를 지워도, 설문 모듈이 코어보다 먼저 와도 적용된다
for (const over of [{ removeTag: true }, { order: ["form", "chat", "core", "term"] }]) {
  const p = await page({ attrs: ON, ...over }); assert.equal(siteOf(p.forms().modal.src), CLEAN); assert.deepEqual(p.errors, []);
}
// 임시 워크스페이스 띠의 요청과 링크
{ const p = await page({ attrs: { ...ON, "data-workspace": "tmp-1" } }); const a = [...p.d.body.children].map((x) => x.shadowRoot?.querySelector("a")).find(Boolean); assert.equal(a.referrerPolicy, "strict-origin"); }
// 약관 임베드와 동의 칸
{ const p = await page({ attrs: ON }); p.d.querySelector("#e").setAttribute("data-quiry-consent", "ad"); p.d.querySelector("#e").append("x"); p.w.Quiry.term.open("terms", { mode: "embed", target: "#b" }); await wait(5);
  assert.equal(p.d.querySelector("#b iframe").referrerPolicy, "strict-origin"); assert.equal(p.d.querySelector("#e a").referrerPolicy, "strict-origin"); }
console.log("PASS page query edge");

// 옛 런타임: 패널까지 한 파일이던 w.js(loader/w.js) + m.js + 새 설문 모듈
for (const attrs of [ON, {}]) {
  const p = await page({ src: { ...now, core: readFileSync(new URL("loader/w.js", root), "utf8") }, path: "w.js", attrs, order: ["core", "m", "form"] });
  assert.equal(siteOf(p.forms().modal.src), attrs === ON ? CLEAN : URL_.split("#")[0]);
  p.w.Quiry.open(); assert.ok(p.w.Quiry.isOpen()); await wait(600);
  const s = p.sent.find((x) => /seen$/.test(x.u)); assert.equal(s.via, attrs === ON ? "fetch" : "beacon"); assert.equal(s.o?.referrerPolicy, attrs === ON ? "strict-origin" : undefined);
  assert.deepEqual(p.errors, []);
}
console.log("PASS page query m.js");

// 캐시로 옵션 이전 버전과 섞인 경우. 얕은 클론이라 옛 커밋이 없으면 이 부분만 건너뛴다
let old; try { old = Object.fromEntries(["core", "chat", "form", "term"].map((n) => [n, execFileSync("git", ["show", `e4941593:loader/${n}.js`], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })])); } catch { console.log("SKIP page query mixed: 옛 커밋 e4941593 이 없어요"); }
if (old) {
  for (const path of ["core.js", "w.js"]) for (const attrs of [ON, {}]) for (const src of [{ ...now, core: old.core }, { ...old, core: now.core }]) {
    const p = await page({ src, path, attrs }); p.w.Quiry.open(); const o = p.chat().got.find((m) => m.type === "open"), f = p.forms();
    assert.ok(p.w.Quiry.isOpen()); assert.ok(o); assert.deepEqual(p.errors, []);
    // 새 모듈은 옛 코어와 만나도 옵션을 따른다
    const cut = attrs === ON && src.chat === now.chat;
    assert.equal(o.page_url, cut ? CLEAN : URL_); assert.equal(siteOf(f.modal.src), cut ? CLEAN : URL_.split("#")[0]);
  }
  console.log("PASS page query mixed");
}
process.exit(0);
