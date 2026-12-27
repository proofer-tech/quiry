// MCP 약관 도구의 사이트 단위 시험: site_required, 항목 id 는 site 없이, 키는 사이트 안에서, copy_consent_items 가 cmd_consent_import 를 부르는지, lead_ 쌍. 가짜 PostgREST, DB 불필요.
// 실행: npx -y tsx --conditions=react-server scripts/test-mcp-consent-site.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const IA = "11111111-1111-1111-1111-111111111111", IB = "22222222-2222-2222-2222-222222222222";
const widgets = [{ id: A, key: "alpha", name: "Alpha", display_name: null, favicon_url: null, favicon_origin: null, allowed_origins: null }, { id: B, key: "beta", name: "Beta", display_name: null, favicon_url: null, favicon_origin: null, allowed_origins: null }];
const items = [
  { id: IA, name: "Marketing A", template_key: "marketing_email", created_at: "2026-01-01", widget_id: A },
  { id: IB, name: "Marketing B", template_key: "marketing_email", created_at: "2026-01-02", widget_id: B },
];
const rpcs: { name: string; body: Record<string, unknown> }[] = [];
const srv = createServer((req, res) => {
  let raw = ""; req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const u = new URL(req.url!, "http://x"); const body = raw ? JSON.parse(raw) : {};
    const last = u.pathname.split("/").pop()!; const single = (req.headers.accept ?? "").includes("object");
    const json = (v: unknown) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(v)); };
    const eq = (k: string) => u.searchParams.get(k)?.replace(/^eq\./, "") ?? null;
    if (u.pathname.includes("/rpc/")) { rpcs.push({ name: last, body }); return json(last === "cmd_consent_import" ? { items: [{ from_item: IA, item_id: IB, text_id: "t", status: "drafted" }] } : "ok"); }
    if (last === "workspaces") { const w = { id: "wA", slug: "a", name: "A", theme: {}, settings: {}, owner_account_id: "acc", deleted_at: null }; return json(single ? w : [w]); }
    if (last === "widgets") return json(widgets);
    if (last === "accounts") return json({ id: "acc", email: "a@x.co", locale: "ko" });
    if (last === "contacts") return json([{ id: "cccccccc-cccc-cccc-cccc-cccccccccccc", merged_into: null }]);
    if (last === "consent_items") {
      let r = items.filter((i) => (!eq("id") || i.id === eq("id")) && (!eq("widget_id") || i.widget_id === eq("widget_id")) && (!eq("template_key") || i.template_key === eq("template_key")));
      return json(single ? r[0] ?? null : r);
    }
    json(single ? null : []);
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";

const { registerConsent } = await import("../src/lib/mcp/consent");
type H = (a: unknown, ctx: unknown) => Promise<{ isError?: boolean; content: { text: string }[] }>;
const tools: Record<string, H> = {};
registerConsent({ registerTool: (n: string, _c: unknown, h: H) => { tools[n] = h; } } as never);
const tok = { tokenId: "t1", apiTokenId: "t1", apiTokenName: "n", workspaceId: "wA", accountId: "acc", keys: new Set(["term.read", "term.write"]) };
const call = (name: string, args: Record<string, unknown> = {}) => tools[name](args, { http: { authInfo: { extra: { tok } } } });
const text = (r: { content: { text: string }[] }) => r.content[0].text;

// 1. 목록은 site 필수, 키는 그 사이트 항목만
const l0 = await call("list_consent_items");
assert.ok(l0.isError && text(l0) === "site_required", text(l0));
const l1 = await call("list_consent_items", { site: "beta" });
assert.deepEqual(JSON.parse(text(l1)).items.map((i: { id: string }) => i.id), [IB]);
assert.equal(text(await call("list_consent_items", { site: "nope" })), "site_not_found");
// 2. 항목 id 로 부르는 도구는 site 없이 된다
assert.ok(!(await call("get_consent_item", { item_id: IA })).isError);
assert.ok(!(await call("create_consent_draft", { item_id: IA, effective_on: "2026-12-20", body: "x" })).isError);
assert.equal(rpcs.at(-1)!.body.p_action, "text_create");
// 3. record_consent: 키는 site 필요, id 는 아니다. 키는 사이트 안 항목에 기록
const e = (item: string) => ({ entries: [{ contact_id: "cccccccc-cccc-cccc-cccc-cccccccccccc", item, action: "grant" }] });
const r0 = await call("record_consent", e("marketing"));
assert.ok(r0.isError && text(r0) === "site_required");
assert.equal(text(await call("get_consent_status", { external_id: "m1", item: "marketing" })), "site_required");
// 경로, 증빙, IP 는 항목별로 meta 에 넘긴다. 형식이 틀린 IP 는 그 항목만 거절한다
const one = e(IA).entries[0];
const r1 = JSON.parse(text(await call("record_consent", { entries: [{ ...one, path: "가입 화면", evidence: "체크박스", ip: "203.0.113.7" }, { ...one, ip: "nope" }] }))).results;
assert.deepEqual(r1.map((x: { ok: boolean }) => x.ok), [true, false], JSON.stringify(r1));
const meta = (rpcs.at(-1)!.body.p_args as { meta: Record<string, unknown> }).meta;
assert.deepEqual([meta.path, meta.evidence, meta.subject_ip, meta.via], ["가입 화면", "체크박스", "203.0.113.7", "mcp"]);
// 3b. create_consent_item 은 site 키로 사이트를 찾아 item_create 를 부른다. publish 는 posted_on 을 넘긴다
assert.equal(text(await call("create_consent_item", { name: "직접" })), "site_required");
assert.ok(!(await call("create_consent_item", { site: "beta", name: "직접" })).isError);
assert.deepEqual(rpcs.at(-1)!.body.p_args, { site_id: B, name: "직접" });
assert.ok(!(await call("publish_consent_text", { text_id: "33333333-3333-3333-3333-333333333333", deploy_note: "n", agreed: true, posted_on: "2025-01-02" })).isError);
assert.equal((rpcs.at(-1)!.body.p_args as { posted_on: string }).posted_on, "2025-01-02");
// 4. copy_consent_items 는 cmd_consent_import 를 사이트 id 로 부른다. lead_ 쌍은 같은 도구
const c = await call("copy_consent_items", { from_site: "alpha", to_site: "beta", item_ids: [IA] });
assert.ok(!c.isError, text(c));
const imp = rpcs.at(-1)!;
assert.equal(imp.name, "cmd_consent_import");
assert.deepEqual([imp.body.p_from, imp.body.p_to, imp.body.p_items], [A, B, [IA]]);
assert.equal(text(await call("copy_consent_items", { from_site: "alpha", to_site: "zzz", item_ids: [IA] })), "site_not_found");
console.log("ok");
srv.close();
