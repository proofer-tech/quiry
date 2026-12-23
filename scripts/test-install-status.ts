// 설치 상태 시험. 가짜 PostgREST(메모리)에 src/lib/install-status.ts 를 붙인다. DB 불필요.
// 실행: npx -y tsx --conditions=react-server scripts/test-install-status.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const widgets: Record<string, Record<string, unknown>> = { s1: { id: "s1", workspace_id: "wA", core_seen_at: null }, sb: { id: "sb", workspace_id: "wB", core_seen_at: null } };
const mods: Record<string, unknown>[] = [];
const srv = createServer((req, res) => {
  let raw = ""; req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const u = new URL(req.url!, "http://x"); const last = u.pathname.split("/").pop()!; const single = (req.headers.accept ?? "").includes("object");
    const eq = (k: string) => u.searchParams.get(k)?.replace(/^eq\./, "") ?? null; const body = raw ? JSON.parse(raw) : null;
    const json = (v: unknown) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(v)); };
    if (last === "widgets") {
      const w = widgets[eq("id")!]; const ok = !!w && (!eq("workspace_id") || w.workspace_id === eq("workspace_id"));
      if (req.method === "PATCH") { if (ok && (!u.searchParams.get("install_ref") || w.install_ref == null)) Object.assign(w, body); return json(null); }
      return json(ok ? (single ? w : [w]) : single ? null : []);
    }
    if (last === "widget_modules") {
      if (req.method === "POST") { for (const r of body) { const i = mods.findIndex((m) => m.widget_id === r.widget_id && m.name === r.name); if (i >= 0) mods[i] = r; else mods.push(r); } return json(null); }
      return json(mods.filter((m) => m.widget_id === eq("widget_id")));
    }
    res.statusCode = 404; json({});
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";
const { reportInstall, siteInstallStatus, parseModules, parseRef, reportSeen } = await import("../src/lib/install-status");
const ctx = { workspace: { id: "wA" } } as never;

// modules 없는 기존 보고: core 만 갱신, 오류 없음
await reportInstall("s1", null);
let st = await siteInstallStatus(ctx, "s1");
assert.ok(st!.core.seen_at); assert.deepEqual(st!.modules, []);
// modules 있는 보고: core 와 form 갱신
await reportInstall("s1", JSON.stringify({ form: "1.0.0", "Bad Name": "x", chat: 3 }));
st = await siteInstallStatus(ctx, "s1");
assert.deepEqual(st!.modules.map((m) => m.name), ["form"]); assert.ok(st!.modules[0].seen_at);
// 같은 모듈을 다시 보고하면 한 줄만 유지
await reportInstall("s1", { form: "1.0.1" });
assert.equal(mods.length, 1);
assert.deepEqual(parseModules("not json"), []); assert.deepEqual(parseModules([1]), []);
// 다른 워크스페이스 사이트는 조회되지 않는다
assert.equal(await siteInstallStatus(ctx, "sb"), null);
// 코어만 / 코어 + chat / 코어 + form 보고 (설치 코드 data-modules 에 따라 코어가 보내는 modules)
widgets.s2 = { id: "s2", workspace_id: "wA", core_seen_at: null };
await reportInstall("s2", {});
st = await siteInstallStatus(ctx, "s2");
assert.ok(st!.core.seen_at); assert.deepEqual(st!.modules, []);
await reportInstall("s2", { chat: "1.0.0" });
st = await siteInstallStatus(ctx, "s2");
assert.deepEqual(st!.modules.map((m) => m.name), ["chat"]);
await reportInstall("s2", { chat: "1.0.0", form: "1.0.0" });
st = await siteInstallStatus(ctx, "s2");
assert.deepEqual(st!.modules.map((m) => m.name), ["chat", "form"]);
// data-ref: 슬러그만 받고, 첫 값만 남긴다(core 만 있는 설치도 포함)
assert.equal(parseRef("llms-chat"), "llms-chat"); assert.equal(parseRef("Bad Ref"), null); assert.equal(parseRef("a".repeat(33)), null); assert.equal(parseRef(null), null);
const rq = new Request("https://quiry.me/api/widget/seen", { method: "POST", headers: { origin: "https://shop.example.com" } });
const w1 = { id: "s1", allowed_origins: ["https://shop.example.com"] };
await reportSeen(w1, "wA", rq, {}, "llms-chat");
assert.equal(widgets.s1.install_ref, "llms-chat"); assert.ok(widgets.s1.install_ref_at);
await reportSeen(w1, "wA", rq, {}, "docs-lovable");
assert.equal(widgets.s1.install_ref, "llms-chat", "이미 있으면 덮지 않는다");
await reportSeen({ id: "sb", allowed_origins: ["https://shop.example.com"] }, "wB", rq, {}, "Bad Ref");
assert.equal(widgets.sb.install_ref, undefined);
console.log("ok install-status");
srv.close();
