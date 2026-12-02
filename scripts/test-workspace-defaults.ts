// 워크스페이스 기본값과 사이트 덮어쓰기 시험. 합친 읽기(effectiveSite), 마이그레이션 전후 같은 값, 웹훅 범위, 같게/따로 전환. DB 불필요.
// 실행: npx -y tsx --conditions=react-server scripts/test-workspace-defaults.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const adapters = [
  { id: "wsHook", workspace_id: "wA", audience: "operator", enabled: true, widget_id: null },
  { id: "s1Hook", workspace_id: "wA", audience: "operator", enabled: true, widget_id: "s1" },
  { id: "s2Hook", workspace_id: "wA", audience: "operator", enabled: true, widget_id: "s2" },
];
const ID1 = "11111111-1111-1111-1111-111111111111";
const wsRow: Record<string, unknown> = { defaults_seeded_at: "t", theme: { color: { primary: "#111111" }, launcher: { position: "left" } }, privacy_url: "https://a/p",
  agent_source: "site", agent_display: "name", agent_avatar: "member", widget_locale: "ko", business_hours: { tz: "Asia/Seoul", days: [1], start: "09:00", end: "18:00" },
  intro_title: "안녕", intro_body: null, faq: [{ q: "q", a: "a" }], notify_operator: { debounceSec: 60 }, notify_contact: { channels: ["email"], delaySec: 180, minIntervalSec: 1800, activeWindowSec: 45 },
  mail_from_name: "프루퍼", mail_reply_to: null };
const widgets: Record<string, Record<string, unknown>> = { [ID1]: { id: ID1, workspace_id: "wA", overrides: [], overrides_seen: [], theme_override: { color: { primary: "#222222" }, name: "유지" }, hours_marker: 1,
  ...Object.fromEntries(["business_hours", "notify_contact", "mail_from_name"].map((k) => [k, "사이트 옛 값"])) } };
const rpcs: Record<string, any>[] = [];
const srv = createServer((req, res) => {
  let raw = ""; req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const u = new URL(req.url!, "http://x"), last = u.pathname.split("/").pop()!;
    const one = String(req.headers.accept).includes("pgrst.object");
    const json = (v: unknown) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(v)); };
    if (u.pathname.includes("/rpc/")) { if (last === "emit_event") rpcs.push(JSON.parse(raw)); }
    if (u.pathname.includes("/rpc/")) return json(last === "account_has_site_permission" ? true : 1);
    if (last === "channel_adapters") {
      const or = u.searchParams.get("or"), m = or && /widget_id\.eq\.([^,)]+)/.exec(or);
      return json(adapters.filter((a) => !or || a.widget_id === null || a.widget_id === m?.[1]));
    }
    if (last === "workspaces" && req.method === "PATCH") { Object.assign(wsRow, JSON.parse(raw)); return json({ id: "wA" }); }
    if (last === "workspaces") return json(wsRow);
    if (last === "widgets" && req.method === "PATCH") { Object.assign(widgets[ID1], JSON.parse(raw)); return json({ id: ID1, key: "k" }); }
    if (last === "widgets") return json(one ? widgets[ID1] : [widgets[ID1]]);
    json(null);
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";

const { effectiveSite, siteSettings } = await import("../src/lib/site-view");
const { mergeTheme } = await import("../src/lib/theme");
const { readSettings, adaptersOf } = await import("../src/lib/notify/core");
const { siteOp } = await import("../src/lib/site-ops");

// ---- 마이그레이션 전후 같은 값 ----
// 전: 사이트가 값을 다 갖고 워크스페이스 테마 위에 사이트 테마를 얹었다. 후: 워크스페이스가 첫 사이트 값을 기본값으로 갖고 다른 섹션만 overrides 에 든다.
const H1 = { tz: "Asia/Seoul", days: [1, 2], start: "09:00", end: "18:00" }, H2 = { tz: "UTC", days: [3], start: "10:00", end: "12:00" };
const N1 = { channels: ["email"], delaySec: 180, minIntervalSec: 1800, activeWindowSec: 45 }, N2 = { channels: ["email", "sms"], delaySec: 5, minIntervalSec: 60, activeWindowSec: 30 };
const before = [
  { id: "a", agent_display: "name", widget_locale: "ko", business_hours: H1, privacy_url: "https://a/p", intro_title: "안녕", faq: [], notify_contact: N1, notify_operator: { debounceSec: 60 }, mail_from_name: "A", theme_override: { color: { primary: "#222" } } },
  { id: "b", agent_display: "name", widget_locale: "en", business_hours: H2, privacy_url: "https://a/p", intro_title: "안녕", faq: [], notify_contact: N2, notify_operator: { debounceSec: 7 }, mail_from_name: "A", theme_override: { color: { primary: "#333" } } },
];
const oldWsTheme = { name: "프루퍼", color: { ink: "#000" } };
const wsAfter = { defaults_seeded_at: "t", theme: { name: "프루퍼", color: { ink: "#000", primary: "#222" } }, agent_source: "site", agent_display: "name", agent_avatar: "member", widget_locale: "ko", business_hours: H1,
  privacy_url: "https://a/p", intro_title: "안녕", intro_body: null, faq: [], notify_operator: { debounceSec: 60 }, notify_contact: N1, mail_from_name: "A", mail_reply_to: null };
const after = [
  { ...before[0], overrides: [] },
  { ...before[1], overrides: ["locale", "hours", "timing", "color"] }, // 사이트 b 만 다른 섹션. 따로 둔 색은 지금 쓰는 값으로 적혀 있다
];
after[1].theme_override = { color: { ink: "#000", primary: "#333" } };
const view = (ws: Record<string, unknown>, theme: unknown, s: Record<string, unknown>) => {
  const e = effectiveSite(ws as never, s), settings = siteSettings({}, e), rs = readSettings({}, e);
  return { locale: settings.widget_locale, hours: settings.businessHours, privacy: e.privacy_url, intro: e.intro_title, contact: rs.contact, operator: rs.operator, from: e.mail_from_name, theme: mergeTheme(theme, e.theme_override) };
};
for (let i = 0; i < 2; i++) {
  const was = view({ defaults_seeded_at: undefined }, oldWsTheme, before[i]); // 컬럼 없는 옛 DB: 사이트 값 그대로
  const now = view(wsAfter, wsAfter.theme, after[i]);
  assert.deepEqual(now, was, `사이트 ${before[i].id} 의 위젯 표시, 고객 알림, 알림 시간이 전후 같다`);
}
// 새 사이트(overrides 빈 배열)는 사이트 컬럼 값과 상관없이 워크스페이스 값
const fresh = effectiveSite(wsAfter as never, { widget_locale: "en", business_hours: H2, notify_contact: N2, overrides: [], theme_override: { color: { primary: "#999" } } } as never);
assert.equal(fresh.widget_locale, "ko"); assert.deepEqual(fresh.business_hours, H1); assert.deepEqual(readSettings({}, fresh).contact.delaySec, 180);
assert.equal(mergeTheme(wsAfter.theme, fresh.theme_override).color?.primary, "#222", "새 사이트 색은 워크스페이스 값");
// 워크스페이스 운영 시간을 바꾸면 따르는 사이트만 바뀐다
const wsNew = { ...wsAfter, business_hours: H2 };
assert.deepEqual(effectiveSite(wsNew as never, after[0] as never).business_hours, H2);
assert.deepEqual(effectiveSite(wsNew as never, after[1] as never).business_hours, H2, "b 는 H2 를 따로 두고 있어 그대로");
assert.deepEqual(effectiveSite({ ...wsAfter, business_hours: H1 } as never, after[1] as never).business_hours, H2, "따로 둔 사이트는 그대로");

// ---- 웹훅 범위 ----
const ids = async (site: string) => (await adaptersOf("wA", "operator", site)).map((a) => a.id).sort();
assert.deepEqual(await ids("s1"), ["s1Hook", "wsHook"], "워크스페이스 웹훅은 모든 사이트에, 사이트 웹훅은 그 사이트에만");
assert.deepEqual(await ids("s2"), ["s2Hook", "wsHook"]);
assert.deepEqual(await ids("s3"), ["wsHook"], "웹훅 없는 사이트도 워크스페이스 웹훅은 받는다");

// ---- 같게/따로 전환 서버 함수 ----
const ctx = { account: { id: "o" }, workspace: { id: "wA", slug: "acme" }, isOwner: true, permissions: new Set<string>(), can: () => true, locale: "ko" } as never;
const w = widgets[ID1];
// 사이트에 값이 있으면(여기서는 "사이트 옛 값") 따로로 켜도 그 값이 유지된다. 이벤트 source 는 kept_site
assert.equal((await siteOp(ctx, "site-override", { site_id: ID1, section: "hours", own: true }))?.status, 200);
assert.equal(w.business_hours, "사이트 옛 값", "사이트 값이 있으면 워크스페이스 값으로 덮지 않는다");
assert.deepEqual(w.overrides, ["hours"]);
assert.equal(rpcs.at(-1)?.p_payload.source, "kept_site"); assert.equal(rpcs.at(-1)?.p_payload.section, "hours");
w.business_hours = H2; // 사이트 값을 저장
assert.equal((await siteOp(ctx, "site-override", { site_id: ID1, section: "hours", own: false }))?.status, 200);
assert.deepEqual(w.overrides, []); assert.deepEqual(w.business_hours, H2, "같게로 바꿔도 사이트 값은 지우지 않는다");
await siteOp(ctx, "site-override", { site_id: ID1, section: "hours", own: true });
assert.deepEqual(w.business_hours, H2, "따로 -> 같게 -> 따로 왕복 뒤 값이 그대로");
// 비어 있으면 워크스페이스 값을 복사한다(faq: 빈 배열). source 는 copied_workspace
w.faq = [];
assert.equal((await siteOp(ctx, "site-override", { site_id: ID1, section: "faq", own: true }))?.status, 200);
assert.deepEqual(w.faq, wsRow.faq, "비어 있는 섹션은 워크스페이스 값이 복사된다");
assert.equal(rpcs.at(-1)?.p_payload.source, "copied_workspace");
// 따르는 섹션에 쓰기는 409, 값은 그대로. 따로인 섹션과 섹션에 묶이지 않은 값은 쓴다
await siteOp(ctx, "site-override", { site_id: ID1, section: "faq", own: false });
const mine = [{ q: "내", a: "값" }]; w.faq = mine; const n = rpcs.length;
const rej = await siteOp(ctx, "widget-faq", { site_id: ID1, faq: [{ q: "x", a: "y" }] });
assert.equal(rej?.status, 409); assert.equal((rej?.body as { error: string }).error, "section_follows_workspace"); assert.equal((rej?.body as { section: string }).section, "faq");
assert.deepEqual(w.faq, mine, "거절하면 DB 값이 안 바뀐다"); assert.equal(rpcs.length, n, "거절은 이벤트가 없다");
assert.equal((await siteOp(ctx, "site-intro", { site_id: ID1, intro_title: "t" }))?.status, 409, "섹션에 묶인 다른 op 도 같다");
assert.equal((await siteOp(ctx, "site-notify", { site_id: ID1, mail_from_name: "m" }))?.status, 409);
assert.equal((await siteOp(ctx, "site-basic", { site_id: ID1, widget_locale: "en" }))?.status, 409);
assert.equal((await siteOp(ctx, "site-basic", { site_id: ID1, name: "새 이름" }))?.status, 200, "이름은 섹션에 묶이지 않아 쓴다");
await siteOp(ctx, "site-override", { site_id: ID1, section: "faq", own: true });
assert.equal((await siteOp(ctx, "widget-faq", { site_id: ID1, faq: [{ q: "x", a: "y" }] }))?.status, 200, "따로면 쓴다");
await siteOp(ctx, "site-override", { site_id: ID1, section: "color", own: true });
assert.deepEqual(w.theme_override, { color: { primary: "#222222" }, name: "유지" }, "사이트 색이 있으면 유지한다");
await siteOp(ctx, "site-override", { site_id: ID1, section: "launcher", own: true });
assert.deepEqual(w.theme_override, { color: { primary: "#222222" }, name: "유지", launcher: { position: "left" } }, "런처는 사이트 값이 없어 워크스페이스 값을 복사하고 다른 키는 둔다");
assert.equal((await siteOp(ctx, "site-override", { site_id: ID1, section: "nope", own: true }))?.status, 400);
// 권한: 디자인 섹션은 site.design, 나머지는 site.manage 를 요구한다(그 키만 가진 계정으로 판정)
const only = (key: string) => ({ ...(ctx as object), isOwner: false, permissions: new Set([key]) }) as never;
const status = async (key: string, section: string) => siteOp(only(key), "site-override", { site_id: ID1, section, own: false }).then((r) => r?.status, () => 403);
assert.equal(await status("site.manage", "launcher"), 403, "디자인 섹션은 site.manage 로 안 된다");
assert.equal(await status("site.design", "launcher"), 200);
assert.equal(await status("site.design", "mail"), 403, "나머지 섹션은 site.design 으로 안 된다");
assert.equal(await status("site.manage", "mail"), 200);
// ---- 워크스페이스 새 대화 기본값 ----
const bigFaq = Array.from({ length: 6 }, (_, i) => ({ q: `q${i}`, a: "a" }));
assert.equal((await siteOp(ctx, "ws-faq", { faq: bigFaq }))?.status, 400, "FAQ 검증은 widget_faq_valid 와 같다(5개 초과 거부)");
assert.equal((await siteOp(ctx, "ws-faq", { faq: [{ q: "질문", a: "" }] }))?.status, 400);
assert.equal((await siteOp(ctx, "ws-faq", { faq: [{ q: " 질문 ", a: "답" }] }))?.status, 200);
assert.deepEqual(wsRow.faq, [{ q: "질문", a: "답" }]);
assert.equal((await siteOp(ctx, "ws-intro", { intro_title: "제목", intro_body: "내용" }))?.status, 200);
assert.equal(wsRow.intro_title, "제목");
assert.equal((await siteOp(ctx, "ws-intro", { intro_title: "x".repeat(81) }))?.status, 400);
assert.equal(await siteOp({ ...(ctx as object), can: () => false } as never, "ws-intro", { intro_title: "z" }).then((r) => r?.status, () => 403), 403, "권한이 없으면 저장이 막힌다");
// 디자인 탭 저장: 따로인 섹션(런처)만 바꾸고 같게인 섹션(색)의 사이트 값은 남는다
w.overrides = ["launcher"]; w.theme_override = { color: { primary: "#222222" }, launcher: { position: "right" } };
assert.equal((await siteOp(ctx, "site-theme", { site_id: ID1, theme: { color: { primary: "#999999" }, launcher: { position: "left" } } }))?.status, 200);
assert.deepEqual(w.theme_override, { color: { primary: "#222222" }, launcher: { position: "left", offsetX: 24, offsetY: 24 } }, "같게인 색의 사이트 값은 보존, 따로인 런처만 저장");
srv.close();
console.log("test-workspace-defaults: ok");
