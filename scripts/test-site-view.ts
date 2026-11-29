// 실행: npx -y tsx scripts/test-site-view.ts
import assert from "node:assert/strict";
import { agentSubject, mailFrom, siteSettings } from "../src/lib/site-view";
import { customerView } from "../src/lib/agent-display";
import { widgetLocale } from "../src/lib/locale";

const wsTheme = { name: "무시", logo: { light: "https://x/ws-logo.png" } };
const ws = { name: "프루퍼", theme: wsTheme, settings: { agent_display: "name", widget_locale: "ko", businessHours: { tz: "Asia/Seoul", days: [1], start: "09:00", end: "18:00" } } };
const real = { name: "이지원", avatar_url: "https://x/me.png", avatar_animal: "fox", avatar_color: "blue" };
const a = { name: "프루퍼", display_name: "A 사이트", favicon_url: "https://x/a.png", agent_source: "site", agent_display: "company_name", agent_avatar: "logo", widget_locale: "en", business_hours: null, notify_contact: { delaySec: 5 }, notify_operator: { debounceSec: 7 } };
const b = { name: "B", display_name: null, favicon_url: null, agent_source: "workspace", agent_display: "company", agent_avatar: "logo", widget_locale: "auto", business_hours: { tz: "UTC", days: [2], start: "10:00", end: "12:00" } };

// 두 사이트의 값이 섞이지 않는다
const sa = siteSettings(ws.settings, a), sb = siteSettings(ws.settings, b);
assert.equal(sa.widget_locale, "en"); assert.equal(sb.widget_locale, "auto");
assert.equal(sa.businessHours, null); assert.deepEqual((sb.businessHours as { tz: string }).tz, "UTC");
assert.deepEqual(sa.contactNotify, { delaySec: 5 }); assert.deepEqual(sa.operatorNotify, { debounceSec: 7 });
assert.equal(widgetLocale(sa, "ko"), "en"); assert.equal(widgetLocale(sb, "en-US"), "en");
// 사이트 없는 문의는 워크스페이스 값
assert.equal(siteSettings(ws.settings, null), ws.settings);
// 응대 주체: 사이트면 사이트 이름과 파비콘
const va = customerView(agentSubject(ws, a), real);
assert.equal(va.name, "A 사이트 (이지원)"); assert.equal(va.avatar, "https://x/a.png");
assert.ok(!JSON.stringify(va).includes("ws-logo"));
// 워크스페이스면 워크스페이스 이름과 로고(테마 이름은 쓰지 않는다)
const vb = customerView(agentSubject(ws, b), real);
assert.equal(vb.name, "프루퍼"); assert.equal(vb.avatar, "https://x/ws-logo.png");
// 이름만, 멤버 이름만, 멤버 사진
assert.equal(customerView(agentSubject(ws, { ...a, agent_display: "company", agent_avatar: "member" }), real).name, "A 사이트");
assert.ok(!JSON.stringify(customerView(agentSubject(ws, { ...a, agent_display: "company" }), real)).includes("이지원"));
const vm = customerView(agentSubject(ws, { ...a, agent_display: "name", agent_avatar: "member" }), real);
assert.equal(vm.name, "이지원"); assert.equal(vm.avatar, "https://x/me.png");
// 사이트 이름이 비면 name
assert.equal(customerView(agentSubject(ws, { ...a, display_name: null, name: "홈페이지" }), real).name, "홈페이지 (이지원)");
// 보내는 이름
assert.equal(mailFrom({ mail_from_name: 'A "팀"<x>' }, "n@x.io"), "A 팀 x <n@x.io>");
assert.equal(mailFrom({ mail_from_name: " " }, "n@x.io"), undefined);
console.log("ok");
