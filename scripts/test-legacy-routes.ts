// 레거시 표 시험: 마이그레이션 시드를 읽어 경로별 판정(301 주소, 세기만, 지나감)을 확인한다. 깨지면 exit 1.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-legacy-routes.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CHAT_HOST, baseUrl, docsRedirect, profileRedirect } from "../src/lib/base-url";
import { LEGACY_HOST, legacyDecision, matchLegacy, type LegacyRoute } from "../src/lib/legacy-routes";

const sql = ["20261213040000_legacy_routes", "20261213060000_legacy_settings_app", "20261213080000_legacy_profile", "20261213100000_legacy_docs_off", "20261213090001_legacy_family_settings"].map((f) => readFileSync(`supabase/migrations/${f}.sql`, "utf8")).join("\n");
// 끄는 줄(update ... set enabled = false where id = 'x')은 표에서 뺀다
const off = new Set([...sql.matchAll(/set enabled = false where id = '([^']+)'/g)].map((m) => m[1]));
const rows = [...sql.matchAll(/^\s*\('([^']+)',\s*'([^']+)',\s*(null|'[^']+'),\s*'(redirect|count)',\s*(\d+),/gm)]
  .map((m) => ({ id: m[1], pattern: m[2], target: m[3] === "null" ? null : m[3].slice(1, -1), mode: m[4] as "redirect" | "count", priority: Number(m[5]) }))
  .filter((r) => !off.has(r.id))
  .sort((a, b) => a.priority - b.priority) as (LegacyRoute & { priority: number })[];
assert.equal(rows.length, 13);
const go = (path: string, search = "") => { const r = matchLegacy(rows, path, search); return r && { id: r.route.id, to: r.to }; };

// 301
assert.deepEqual(go("/console/x/inbox"), { id: "console-chat", to: "https://chat.quiry.me/console/x/inbox" });
assert.deepEqual(go("/console/x"), { id: "console-chat", to: "https://chat.quiry.me/console/x" });
assert.deepEqual(go("/console/x/settings/design", "?a=1"), { id: "console-chat", to: "https://chat.quiry.me/console/x/settings/design?a=1" });
assert.deepEqual(go("/console/x/contacts"), { id: "console-lead-list", to: "https://lead.quiry.me/x" });
assert.deepEqual(go("/console/x/contacts/c1", "?tab=a"), { id: "console-lead-detail", to: "https://lead.quiry.me/x/contacts/c1?tab=a" });
assert.deepEqual(go("/c"), { id: "inquiry-pages", to: "https://chat.quiry.me/c" });
assert.deepEqual(go("/c/site1/conv", "?z=1"), { id: "inquiry-pages", to: "https://chat.quiry.me/c/site1/conv?z=1" });
assert.deepEqual(go("/en"), { id: "landing-en", to: "https://chat.quiry.me/en" });
assert.deepEqual(go("/channeltalk"), { id: "channeltalk", to: "https://chat.quiry.me/channeltalk" });
assert.deepEqual(go("/en/channeltalk"), { id: "channeltalk", to: "https://chat.quiry.me/en/channeltalk" });
// 설정: 문의 아닌 앱은 남고(세기만), 문의/앱 없음은 chat 으로 301
assert.deepEqual(go("/console/ws/settings/app/lead/fields", "?app=lead"), { id: "console-settings-app", to: null });
for (const a of ["form", "link", "send", "family"]) assert.deepEqual(go("/console/ws/settings", `?app=${a}`), { id: "console-settings-app", to: null }, a);
assert.deepEqual(go("/console/ws/settings/design"), { id: "console-chat", to: "https://chat.quiry.me/console/ws/settings/design" });
assert.deepEqual(go("/console/ws/settings", "?app=inquiry"), { id: "console-chat", to: "https://chat.quiry.me/console/ws/settings?app=inquiry" });
assert.deepEqual(go("/console/ws/settings", "?app="), { id: "console-chat", to: "https://chat.quiry.me/console/ws/settings?app=" });
// 내 정보: app 값과 상관없이 chat 으로 보내지 않는다(quiry.me 에 남아 프록시가 ?app=family 로 맞춘다)
for (const s of ["", "?app=inquiry", "?app=lead", "?app=family", "?app="]) assert.deepEqual(go("/console/ws/settings/profile", s), { id: "console-settings-family", to: null }, s);
assert.deepEqual(go("/console/ws/settings/profile/"), { id: "console-settings-family", to: null });
assert.deepEqual(go("/console/ws/settings/profilex"), { id: "console-chat", to: "https://chat.quiry.me/console/ws/settings/profilex" });
assert.deepEqual(go("/console/ws/inbox", "?app=lead"), { id: "console-chat", to: "https://chat.quiry.me/console/ws/inbox?app=lead" });
// 세기만
for (const [p, id] of [["/w.js", "widget-js"], ["/m.js", "module-js"], ["/m/form.js", "module-files"], ["/w/acme/site", "widget-frame"]]) assert.deepEqual(go(p), { id, to: null }, p);
// 지나감: 워크스페이스 고르기, 루트, 로그인, API, 약관, 패밀리, 비슷한 이름
for (const p of ["/", "/console", "/console/", "/login", "/auth/callback", "/api/v1/x", "/api/mcp", "/terms", "/en/terms", "/privacy", "/en/privacy", "/family", "/cx", "/docsx", "/channeltalks", "/enx", "/w.json"]) assert.equal(go(p), null, p);
// 호스트: quiry.me 와 localhost 만. chat., lead. 등 하위 도메인은 표를 안 본다
for (const h of ["quiry.me", "localhost:3000", "localhost"]) assert.ok(LEGACY_HOST.test(h), h);
for (const h of ["chat.quiry.me", "chat.localhost:3000", "lead.quiry.me", "quiry.me.evil.com", "form.localhost:3000"]) assert.ok(!LEGACY_HOST.test(h), h);
const none = await legacyDecision("chat.localhost:3000", "GET", "/console/x/inbox", "", () => { throw new Error("세면 안 된다"); });
assert.equal(none, null);
// 내 정보 주소 정리(프록시): chat 은 quiry.me 로, 그 밖은 ?app=family 가 없을 때만 같은 호스트로
const B = baseUrl();
assert.equal(profileRedirect("chat.quiry.me", "/console/ws/settings/profile", ""), `${B}/console/ws/settings/profile?app=family`);
assert.equal(profileRedirect("chat.quiry.me", "/console/ws/settings/profile", "?app=inquiry&e=email"), `${B}/console/ws/settings/profile?app=family&e=email`);
assert.equal(profileRedirect("chat.localhost:3000", "/console/ws/settings/profile", "?app=family"), `${B}/console/ws/settings/profile?app=family`);
assert.equal(profileRedirect("quiry.me", "/console/ws/settings/profile", "?app=family"), null);
assert.equal(profileRedirect("quiry.me", "/console/ws/settings/profile", "?e=owner&app=family"), null);
assert.equal(profileRedirect("quiry.me", "/console/ws/settings/profile", ""), "/console/ws/settings/profile?app=family");
assert.equal(profileRedirect("localhost:3000", "/console/ws/settings/profile", "?app=lead"), "/console/ws/settings/profile?app=family");
for (const p of ["/console/ws/settings", "/console/ws/settings/profilex", "/console/ws/settings/me", "/console/ws/inbox"]) assert.equal(profileRedirect("chat.quiry.me", p, ""), null, p);
// 전체 설정: app 값과 상관없이 chat 으로 보내지 않는다
const FAM = ["workspace", "integrations", "webhooks", "webhooks/new", "webhooks/w1", "legal", "sites", "sites/new", "sites/k1", "sites/k1/install", "members", "groups", "tokens", "me/notifications"];
for (const p of FAM) for (const s of ["", "?app=inquiry", "?app=lead", "?app=family"]) assert.deepEqual(go(`/console/ws/settings/${p}`, s), { id: "console-settings-family", to: null }, p + s);
for (const p of ["/console/ws/settings/membersx", "/console/ws/settings/me", "/console/ws/settings/s/k/design"]) assert.equal(go(p)?.id, "console-chat", p);
// 리다이렉트 고리 없음: 줄이 없을 때(표가 비어도)와 있을 때 모두, 시작 주소를 따라가면 두 번 안에 멈춘다
// chat 호스트: 프록시 308 -> quiry.me(?app=family). quiry.me: 표는 세기만 하고 프록시가 ?app=family 를 붙이면 그 주소는 null
const follow = (host: string, path: string, search: string, tbl: (LegacyRoute & { priority: number })[]) => {
  for (let n = 0; n < 5; n++) {
    if (LEGACY_HOST.test(host)) { const h = matchLegacy(tbl, path, search); if (h?.to) { const u = new URL(h.to); host = u.host; path = u.pathname; search = u.search; continue; } }
    const r = profileRedirect(host, path, search);
    if (!r) return { host, path, search };
    const u = new URL(r, `https://${host}`);
    host = r.startsWith("http") ? u.host : host; path = u.pathname; search = u.search;
  }
  throw new Error(`리다이렉트 고리: ${host}${path}${search}`);
};
const CHAT = /^chat\./;
for (const tbl of [[], rows]) for (const p of FAM) for (const h of ["chat.quiry.me", "quiry.me"]) for (const s of ["", "?app=inquiry", "?app=family"]) {
  const end = follow(h, `/console/ws/settings/${p}`, s, tbl);
  assert.ok(end.search.includes("app=family") && !CHAT.test(end.host), `${h} ${p} ${s}`);
}
// 매뉴얼: quiry.me 는 표가 보내지 않고(docs 줄 꺼짐), chat 은 quiry.me 로 보낸다. 목적지는 chat 이 아니라 고리가 없다
for (const p of ["/docs", "/docs/install.md", "/en/docs", "/en/docs/install"]) assert.equal(go(p), null, p);
assert.equal(docsRedirect("chat.quiry.me", "/docs", ""), `${B}/docs`);
assert.equal(docsRedirect("chat.quiry.me", "/en/docs/install", "?a=1"), `${B}/en/docs/install?a=1`);
assert.equal(docsRedirect("chat.localhost:3000", "/docs/install.md", ""), `${B}/docs/install.md`);
for (const h of ["quiry.me", "localhost:3000", "form.quiry.me"]) assert.equal(docsRedirect(h, "/docs", ""), null, h);
for (const p of ["/docsx", "/en/docsx", "/c/x", "/en"]) assert.equal(docsRedirect("chat.quiry.me", p, ""), null, p);
const dest = new URL(docsRedirect("chat.quiry.me", "/docs", "")!);
assert.ok(!CHAT_HOST.test(dest.host), "리다이렉트 고리");
console.log("legacy-routes ok");
