// quiry 자체 문의 위젯(SiteWidget)의 화면별 판정. 깨지면 exit 1.
// src/app 에 page.tsx 를 새로 만들면 아래 PAGES 의 맞는 줄에 적어야 통과한다. 방문자 화면이면 "none" 이다.
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import config from "../next.config";
import { TERM_WS, widgetMode, type WidgetMode } from "../src/components/embed/widget-mode";

// 1. 판정 표: 호스트, 주소(브라우저에 보이는 경로)
const HOSTS = ["quiry.me", "localhost"];
const sub = (app: string) => [`${app}.quiry.me`, `${app}.localhost`];
const rows: [string[], WidgetMode, string][] = [
  [sub("term"), "none", "/acme/privacy /acme/terms /acme/privacy/3 /acme/0b6f2c1e-1111-2222-3333-444455556666 /acme/0b6f2c1e-1111-2222-3333-444455556666/2 /ACME/privacy /withcto/privacy /m-shop/terms /term/p/acme/privacy /term/p/acme/terms"],
  [HOSTS, "none", "/term/p/acme/privacy /term/p/acme/privacy/2 /term/p/acme/terms"],
  [sub("send"), "none", "/u/abc123 /send/u/abc123"],
  [HOSTS, "none", "/send/u/abc123"],
  [sub("form"), "none", "/f/abc /form/f/abc"],
  [HOSTS, "none", "/form/f/abc"],
  [sub("link"), "none", "/abc123 /link/go/abc123 /link/gone"],
  [HOSTS, "none", "/w/acme/main /c /c/acme /c/acme/1 /console/acme/settings/theme /console/acme/settings/design"],
  [HOSTS, "show", "/ /terms /terms/dpa /privacy /en /en/terms /en/privacy /docs /docs/install /claim/tok /login /api/oauth/authorize"],
  [[...sub("term"), ...sub("send"), ...sub("form"), ...sub("link")], "show", "/"],
  // term 호스트의 한 마디 주소는 바깥 페이지가 그대로 열린다. login, claim 이 아닌 콘솔 입구도 그대로다
  [sub("term"), "show", "/en /terms /privacy /login"],
  [[...HOSTS, ...sub("term"), ...sub("send"), ...sub("form"), ...sub("link")], "hidden", "/console/acme /console/acme/inbox /Console/acme"],
  // 레일이 없는 화면: 워크스페이스를 고르는 /console, form 과 lead 호스트의 랜딩, 로그인, 초대 수락
  [[...HOSTS, ...sub("term"), ...sub("send"), ...sub("form"), ...sub("link"), ...sub("lead")], "show", "/console /login"],
  [sub("form"), "show", "/en /tally /claim/tok /form/en /form/tally"],
  [sub("form"), "hidden", "/console/acme/f/1 /console/acme/site /form/acme"],
  // 대문자로 연 방문자 주소
  [sub("form"), "none", "/F/abc /FORM/F/abc"], [sub("send"), "none", "/U/abc123 /Send/U/abc123"], [HOSTS, "none", "/Send/u/abc123 /Form/f/abc /TERM/p/acme/privacy"],
  [sub("term"), "none", "/TERM/P/acme/privacy /ACME/Privacy"], [sub("link"), "none", "/ABC123 /Console /Link/Go/abc123 /LINK/gone"],
  [sub("link"), "show", "/en /login /docs /terms /privacy"],
  [sub("link"), "hidden", "/console/acme/links /console/acme/links/1 /acme/links"],
  [sub("lead"), "hidden", "/console/acme /console/acme/contacts/1 /lead/acme"],
];
for (const [hosts, mode, paths] of rows) for (const h of hosts) for (const p of paths.split(" ")) assert.equal(widgetMode(h, p), mode, `${h}${p}`);

// 1-2. 오류 화면: 사용자의 고객이 겪는 화면(사용자의 화면)은 직접 열어도 붙이지 않는다. 사용자가 겪는 콰이어리의 화면은 직접과 iframe 이 각각 아래와 같다
const err: [string, string, WidgetMode, WidgetMode][] = [ // 호스트, 주소, 직접, iframe
  ["term.quiry.me", "/acme/night_ad", "none", "none"], ["term.localhost", "/nows/privacy", "none", "none"], ["term.localhost", "/acme/privacy/29990101-9", "none", "none"],
  ["term.localhost", "/nows/terms", "none", "none"], ["term.localhost", "/acme", "none", "none"], ["term.quiry.me", "/ACME/", "none", "none"],
  ["send.localhost", "/u/nosuch", "none", "none"], ["quiry.me", "/send/u/nosuch", "none", "none"],
  ["quiry.me", "/term/p/nows/privacy", "none", "none"], ["form.quiry.me", "/f/abc", "none", "none"], ["link.quiry.me", "/abc123", "none", "none"], ["quiry.me", "/link/gone", "none", "none"],
  ["quiry.me", "/w/acme/main", "none", "none"], ["quiry.me", "/c/acme", "none", "none"], ["quiry.me", "/console/acme", "show", "show"],
  // 삭제 예약, 잠긴 워크스페이스의 안내 카드(errPage 와 같은 표시로 판정한다)
  ["quiry.me", "/console/acme/inbox", "show", "show"], ["lead.quiry.me", "/console/acme/contacts", "show", "show"], ["form.quiry.me", "/console/acme/f/1", "show", "show"],
  // 짧은 주소, 설문, 수신 거부 주소를 잘못 옮기거나 잘라 연 404
  ["link.quiry.me", "/abc", "none", "none"], ["link.localhost", "/abc", "none", "none"], ["link.quiry.me", "/abcdefghijklmn", "none", "none"], ["link.quiry.me", "/abc123.", "none", "none"],
  ["form.quiry.me", "/f", "none", "none"], ["form.localhost", "/f", "none", "none"], ["send.quiry.me", "/u", "none", "none"], ["send.localhost", "/u", "none", "none"],
  // 짧은 주소로 보지 않는 이름과 quiry 화면의 오류, 다른 호스트의 같은 모양
  ["link.quiry.me", "/console", "show", "show"], ["link.quiry.me", "/console/acme/links", "show", "show"], ["link.quiry.me", "/login", "show", "show"], ["link.quiry.me", "/landing", "show", "show"],
  ["link.quiry.me", "/en", "show", "show"], ["link.quiry.me", "/", "show", "show"], ["form.quiry.me", "/claim", "show", "show"], ["send.quiry.me", "/nosuch", "show", "show"], ["quiry.me", "/f", "show", "show"], ["quiry.me", "/u", "show", "show"],
  // term 호스트의 quiry 안내 페이지 서버 오류
  ["term.quiry.me", "/docs", "show", "show"], ["term.quiry.me", "/terms", "show", "show"], ["term.localhost", "/privacy", "show", "show"], ["term.localhost", "/en/", "show", "show"],
  // 대문자로 연 방문자 주소의 오류
  ["form.quiry.me", "/F/abc", "none", "none"], ["send.quiry.me", "/U/nosuch", "none", "none"], ["send.quiry.me", "/U", "none", "none"], ["link.quiry.me", "/EN", "show", "show"],
  // 디자인과 테마 설정의 오류 화면
  ["quiry.me", "/console/acme/settings/design", "show", "show"], ["chat.quiry.me", "/console/acme/settings/theme", "show", "show"],
  ["quiry.me", "/nosuch", "show", "show"], ["quiry.me", "/terms", "show", "show"], ["form.quiry.me", "/nosuch", "show", "show"],
];
for (const [h, p, top, framed] of err) {
  assert.equal(widgetMode(h, p, true), top, `err ${h}${p}`);
  assert.equal(widgetMode(h, p, true, true), h.startsWith("term.") ? "none" : framed, `err iframe ${h}${p}`);
}
assert.equal(widgetMode("term.quiry.me", "/docs"), "show");
for (const p of ["/acme/privacy", "/acme"]) assert.equal(widgetMode("term.localhost", p, false, true), "none", `iframe ${p}`);

// 2. 모든 page.tsx 는 내부 경로 기준으로 분류돼 있어야 한다([x] 는 x 로 바꿔 판정한다)
const PAGES: Record<WidgetMode, string> = {
  none: `c c/[site] c/[site]/[conversation] c/last c/me c/new c/offline c/services c/verify w/[...rest] w/[ws]/[widget]
    term/p/[ws]/[item]/[[...ver]] term/p/[ws]/terms send/u/[token] form/f/[id] link/go/[hash] link/gone
    console/[ws]/settings/design console/[ws]/settings/theme`,
  hidden: `console/forbidden console/[ws] console/[ws]/contacts console/[ws]/contacts/[id] console/[ws]/inbox console/[ws]/settings
    console/[ws]/settings/app/[app]/[item] console/[ws]/settings/app/lead/fields console/[ws]/settings/app/lead/import console/[ws]/settings/contact-fields
    console/[ws]/settings/conversation console/[ws]/settings/groups console/[ws]/settings/integrations console/[ws]/settings/legal
    console/[ws]/settings/me/notifications console/[ws]/settings/members console/[ws]/settings/notifications console/[ws]/settings/notifications/webhooks/[id]
    console/[ws]/settings/notifications/webhooks/new console/[ws]/settings/plan console/[ws]/settings/plan/credits console/[ws]/settings/plan/single
    console/[ws]/settings/profile console/[ws]/settings/s/[site] console/[ws]/settings/s/[site]/conversation console/[ws]/settings/s/[site]/notifications
    console/[ws]/settings/s/[site]/notifications/webhooks/[id] console/[ws]/settings/s/[site]/notifications/webhooks/new console/[ws]/settings/sites/new
    console/[ws]/settings/sites/[site] console/[ws]/settings/sites/[site]/conversation console/[ws]/settings/sites/[site]/install
    console/[ws]/settings/sites/[site]/notifications console/[ws]/settings/sites/[site]/notifications/webhooks/[id]
    console/[ws]/settings/sites/[site]/notifications/webhooks/new console/[ws]/settings/tokens console/[ws]/settings/webhooks console/[ws]/settings/webhooks/[id]
    console/[ws]/settings/webhooks/new console/[ws]/settings/widgets console/[ws]/settings/workspace
    console/[ws]/settings/s/[site]/design console/[ws]/settings/sites/[site]/design
    lead/[ws] lead/[ws]/contacts/[id] lead/[ws]/fields lead/[ws]/import`,
  show: `/ console api/oauth/authorize channeltalk claim/[token] docs/[[...slug]] en en/channeltalk en/docs/[[...slug]] en/privacy en/terms en/terms/dpa
    family landing-family login login/expired privacy terms terms/dpa
    form form/en form/tally form/[ws] form/[ws]/[site] form/[ws]/[site]/archive form/[ws]/[site]/install form/[ws]/f/[id] form/[ws]/f/[id]/responses form/[ws]/f/[id]/settings
    link link/en link/[ws]/links link/[ws]/links/[id]
    send send/en send/[ws] send/[ws]/s/[id] send/[ws]/s/[id]/archive send/[ws]/sms send/[ws]/templates
    term term/en term/[ws] term/[ws]/i/[id]`,
};
const listed = new Map<string, WidgetMode>();
for (const [mode, s] of Object.entries(PAGES)) for (const r of s.trim().split(/\s+/)) listed.set(r, mode as WidgetMode);
const found = readdirSync(new URL("../src/app", import.meta.url), { recursive: true, encoding: "utf8" })
  .filter((f) => /(^|\/)page\.tsx$/.test(f)).map((f) => f.replace(/\/?page\.tsx$/, "") || "/");
assert.deepEqual(found.filter((r) => !listed.has(r)), [], "분류하지 않은 page.tsx 가 있어요. PAGES 에 적어 주세요");
assert.deepEqual([...listed.keys()].filter((r) => !found.includes(r)), [], "없어진 page.tsx 가 PAGES 에 남아 있어요");
for (const [route, mode] of listed) {
  const path = route === "/" ? "/" : "/" + route.replace(/\[+\.*(\w+)\]+/g, "$1");
  assert.equal(widgetMode("quiry.me", path), mode, path);
}

// 3. 공개 약관 규칙이 next.config.ts 의 다시 쓰기와 같아야 한다
(async () => {
  const rw = (await config.rewrites!()) as { beforeFiles: { source: string; destination: string }[] };
  const pub = rw.beforeFiles.filter((r) => r.destination.startsWith("/term/p/")).map((r) => r.source);
  assert.deepEqual(pub, [`/:ws(${TERM_WS})/terms`, `/:ws(${TERM_WS})/:item/:ver*`]);
  console.log("ok");
})();
