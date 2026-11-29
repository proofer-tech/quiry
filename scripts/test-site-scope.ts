// 사이트 범위 권한과 사이트 설정 op 시험. 작은 가짜 PostgREST 서버(메모리)에 실제 코드(console-auth.ts, site-ops.ts)를 붙인다. DB 불필요.
// 실행: npx -y tsx --conditions=react-server scripts/test-site-scope.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

// 계정 m 은 그룹 하나(범위: 사이트 s1 만, 키 site.manage, notification.rule.manage). 계정 a 는 모든 사이트 범위 그룹(site.manage)
const scope: Record<string, { all: boolean; sites: string[] }> = { m: { all: false, sites: ["s1"] }, a: { all: true, sites: [] } };
const sitesOfWs: Record<string, string[]> = { wA: ["s1", "s2"], wB: ["sB"] };
const widgets: Record<string, Record<string, unknown>> = { s1: { workspace_id: "wA" }, s2: { workspace_id: "wA" }, sB: { workspace_id: "wB" } };
const events: Record<string, unknown>[] = [];
const srv = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const u = new URL(req.url!, "http://x");
    const body = raw ? JSON.parse(raw) : {};
    const last = u.pathname.split("/").pop()!;
    const json = (v: unknown) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(v)); };
    if (u.pathname.includes("/rpc/")) {
      if (last === "account_has_site_permission") {
        const g = scope[body.p_account];
        return json(!!g && (g.all || (body.p_site !== null && g.sites.includes(body.p_site))));
      }
      if (last === "account_site_ids") {
        const g = scope[body.p_account];
        return json(!g ? [] : sitesOfWs[body.p_ws].filter((s) => g.all || g.sites.includes(s)));
      }
      if (last === "emit_event") { events.push(body); return json(1); }
    }
    if (last === "widgets" && req.method === "PATCH") {
      const id = u.searchParams.get("id")!.slice(3), ws = u.searchParams.get("workspace_id")!.slice(3);
      const w = widgets[id];
      if (!w || w.workspace_id !== ws) return json(null);
      Object.assign(w, body);
      return json({ id });
    }
    json(null);
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";

const { canSite, assertCanSite, accountSiteIds, Forbidden } = await import("../src/lib/site-scope");
const { siteOp } = await import("../src/lib/site-ops");
const S = await import("../src/lib/site-settings");

const KEYS = ["site.manage", "notification.rule.manage"];
const ctxOf = (id: string, ws = "wA", isOwner = false) => ({ account: { id }, workspace: { id: ws }, isOwner, permissions: new Set(KEYS), can: (k: string) => isOwner || KEYS.includes(k) }) as never;
const m = ctxOf("m"), a = ctxOf("a"), owner = ctxOf("o", "wA", true);
const id1 = "11111111-1111-1111-1111-111111111111"; // 위젯 표의 이름과 맞추지 않고 uuid 형식만 맞춘 별칭은 아래에서 등록한다
widgets[id1] = { workspace_id: "wA" }; scope.m.sites.push(id1); sitesOfWs.wA.push(id1);
const id2 = "22222222-2222-2222-2222-222222222222"; widgets[id2] = { workspace_id: "wA" }; sitesOfWs.wA.push(id2);
const idB = "33333333-3333-3333-3333-333333333333"; widgets[idB] = { workspace_id: "wB" }; sitesOfWs.wB.push(idB);

// 판정: 범위 안 사이트만 통과, 범위 밖과 사이트 없음(추가)은 거부
assert.equal(await canSite(m, "site.manage", id1), true, "범위 안");
assert.equal(await canSite(m, "site.manage", id2), false, "범위 밖");
assert.equal(await canSite(m, "site.manage", null), false, "선택 범위 그룹은 사이트 추가 불가");
assert.equal(await canSite(a, "site.manage", null), true, "모든 사이트 범위는 추가 가능");
assert.equal(await canSite(ctxOf("m", "wA"), "site.design", id1), false, "가지지 않은 키는 DB 를 부르기 전에 거부");
await assert.rejects(assertCanSite(m, "site.manage", id2), Forbidden);
assert.deepEqual(await accountSiteIds(m, KEYS), ["s1", id1], "목록은 범위 안 사이트만");
assert.deepEqual(await accountSiteIds(ctxOf("x"), []), [], "키가 없으면 빈 목록");

// op: 범위 밖 사이트 id 는 거부되고 저장되지 않는다
await assert.rejects(siteOp(m, "site-basic", { site_id: id2, name: "해킹" }), Forbidden);
assert.equal(widgets[id2].display_name, undefined, "범위 밖 값 불변");
await assert.rejects(siteOp(m, "widget-faq", { widget_id: id2, faq: [] }), Forbidden);
await assert.rejects(siteOp(m, "site-delete", { site_id: id2 }), Forbidden);
await assert.rejects(siteOp(m, "site-add", { key: "new-site", name: "새 사이트" }), Forbidden);
// 범위 안은 저장되고 이벤트가 남는다
const r1 = await siteOp(m, "site-basic", { site_id: id1, name: " 우리 사이트 ", widget_locale: "en" });
assert.equal(r1?.status, 200);
assert.deepEqual([widgets[id1].display_name, widgets[id1].widget_locale], ["우리 사이트", "en"]);
assert.deepEqual((events.at(-1) as { p_payload: { fields: string[] } }).p_payload.fields, ["display_name", "widget_locale"]);
// 다른 워크스페이스 사이트 id: 소유자여도 워크스페이스 조건에 걸려 404 이고 값은 불변
assert.equal((await siteOp(owner, "site-basic", { site_id: idB, name: "침입" }))?.status, 404);
assert.equal(widgets[idB].display_name, undefined);
assert.equal((await siteOp(a, "site-intro", { site_id: idB, intro_title: "침입" }))?.status, 404, "모든 사이트 범위여도 다른 워크스페이스는 404");
// 검증: 잘못된 값은 400 이고 필드를 알린다
assert.deepEqual((await siteOp(m, "site-basic", { site_id: id1, privacy_url: "javascript:alert(1)" }))?.body, { error: "bad_request", field: "privacy_url" });
assert.equal((await siteOp(m, "site-agent", { site_id: id1, agent_source: "x" }))?.status, 400);
assert.equal((await siteOp(m, "site-notify", { site_id: id1, mail_from_name: "a@b" }))?.status, 400);
assert.equal((await siteOp(m, "site-basic", { site_id: id1 }))?.status, 400, "바꿀 값이 없으면 400");
assert.equal(await siteOp(m, "send", {}), null, "사이트 op 가 아니면 null");
// 사이트 디자인: site.design 이 없으면 거부, 있으면 색과 런처만 사이트에 저장(이름과 로고는 버림), 잘못된 값은 400, 다른 워크스페이스는 404
const o2 = { ...(owner as object), locale: "ko" } as never;
await assert.rejects(siteOp(m, "site-theme", { site_id: id1, theme: { color: { primary: "#112233" } } }), Forbidden);
assert.equal(widgets[id1].theme_override, undefined, "권한 없으면 불변");
assert.equal((await siteOp(o2, "site-theme", { site_id: id1, theme: { name: "x", color: { primary: "#112233" }, logo: { light: "https://a.co/l.png" }, launcher: { position: "left", offsetX: 8, offsetY: 9 } } }))?.status, 200);
const ov = widgets[id1].theme_override as Record<string, unknown>;
assert.equal((ov.color as { primary: string }).primary, "#112233");
assert.deepEqual([ov.name, ov.logo, ov.greeting], [undefined, undefined, undefined], "이름, 로고, 인사말은 저장하지 않는다");
assert.equal(widgets[id2].theme_override, undefined, "다른 사이트에 섞이지 않는다");
assert.equal((await siteOp(o2, "site-theme", { site_id: id1, theme: { color: { primary: "red;}" } } }))?.status, 400);
assert.equal((await siteOp(o2, "site-theme", { site_id: idB, theme: {} }))?.status, 404);
// 파서
assert.deepEqual(S.parseHours({ tz: "Asia/Seoul", days: [1, 1, 0], start: "09:00", end: "18:00" }), { tz: "Asia/Seoul", days: [0, 1], start: "09:00", end: "18:00" });
assert.equal(S.parseHours({ tz: "Asia/Seoul", days: [7], start: "09:00", end: "18:00" }), undefined);
assert.equal(S.parseHours({ tz: "Asia/Seoul", days: [1], start: "18:00", end: "09:00" }), undefined);
assert.equal(S.parseContactNotify({ channels: ["email"], delaySec: 5, minIntervalSec: 5, activeWindowSec: 14 }), undefined);
assert.deepEqual(S.parseOrigins("https://a.co, ftp://x https://b.co/ https://a.co"), ["https://a.co", "https://b.co"]);
console.log("site-scope ok");
srv.close();
