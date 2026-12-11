// 설문 위쪽 표시 저장(form-header) 시험. 가짜 PostgREST 서버(메모리)에 실제 form-ops.ts 를 붙인다. DB 불필요.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-form-header.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const FORM = "11111111-1111-1111-1111-111111111111", SITE = "22222222-2222-2222-2222-222222222222";
let row: Record<string, unknown> = { id: FORM, widget_id: SITE, status: "open", submit_by: "anyone", header_source: "site", header_name: null, header_icon: null };
const events: Record<string, unknown>[] = [], uploads: string[] = [];
const srv = createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const raw = Buffer.concat(chunks), u = new URL(req.url!, "http://x");
    const json = (v: unknown) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(v)); };
    if (u.pathname.includes("/storage/")) { uploads.push(u.pathname); return json({ Key: "ok" }); }
    if (u.pathname.includes("/rpc/")) { if (u.pathname.endsWith("emit_event")) events.push(JSON.parse(raw.toString())); return json(true); }
    if (u.pathname.endsWith("/forms") && req.method === "PATCH") { row = { ...row, ...JSON.parse(raw.toString()) }; return json(row); }
    if (u.pathname.endsWith("/forms")) return json(row);
    json(null);
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";

const { formOp } = await import("../src/lib/form-ops");
const { t } = await import("../src/lib/i18n");
const ctx = (keys: string[]) => ({ account: { id: "a" }, workspace: { id: "w" }, isOwner: false, permissions: new Set(keys), can: (k: string) => keys.includes(k) }) as never;
const mgr = ctx(["form.manage"]);
const png = (w: number, h: number) => { const b = Buffer.alloc(33); Buffer.from("89504e470d0a1a0a", "hex").copy(b); b.write("IHDR", 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
const file = (type: string, bytes: Buffer, size = bytes.length) => ({ type, size, bytes: async () => bytes });
const run = (b: Record<string, unknown>) => formOp(mgr, "form-header", { form_id: FORM, ...b });

// 권한: form.manage 없이는 거부
await assert.rejects(formOp(ctx(["form.read"]), "form-header", { form_id: FORM, header_source: "workspace" }));
// 정상 저장: 바뀐 칸만 payload 에 실린다
let r = await run({ header_source: "form", header_name: "  고객지원  ", header_icon: file("image/png", png(64, 64)) });
assert.equal(r?.status, 200);
assert.equal(row.header_name, "고객지원");
assert.match(String(row.header_icon), /branding\/w\/form-/);
const ev = events.at(-1)!.p_payload as Record<string, unknown>;
assert.equal(events.at(-1)!.p_type, "form.updated");
assert.deepEqual(ev.changed, ["header_source", "header_name", "header_icon"]);
// 일부만 바꾸면 그 칸만, 아이콘 null 은 지운다
r = await run({ header_icon: null });
assert.deepEqual((events.at(-1)!.p_payload as Record<string, unknown>).changed, ["header_icon"]);
assert.equal(row.header_icon, null);
// header_name_required: form 인데 이름이 비면 거절, 저장 안 됨
const before = JSON.stringify(row);
r = await run({ header_name: "   " });
assert.deepEqual([r?.status, r?.body], [400, { error: "header_name_required" }]);
assert.equal(JSON.stringify(row), before);
// 40자 초과
assert.deepEqual((await run({ header_name: "가".repeat(41) }))?.body, { error: "header_name_too_long" });
assert.equal((await run({ header_name: "가".repeat(40) }))?.status, 200);
// 형식, 크기, 정사각형
assert.deepEqual((await run({ header_icon: file("image/gif", Buffer.alloc(10)) }))?.body, { error: "header_icon_type" });
assert.deepEqual((await run({ header_icon: file("image/png", png(8, 8), 1024 * 1024 + 1) }))?.body, { error: "header_icon_size" });
assert.deepEqual((await run({ header_icon: file("image/png", png(64, 32)) }))?.body, { error: "header_icon_square" });
assert.deepEqual((await run({ header_icon: file("image/svg+xml", Buffer.from('<svg viewBox="0 0 10 20"></svg>')) }))?.body, { error: "header_icon_square" });
assert.equal((await run({ header_icon: file("image/svg+xml", Buffer.from('<svg viewBox="0 0 10 10"></svg>')) }))?.status, 200);
assert.deepEqual((await run({ header_source: "x" }))?.body, { error: "header_source_invalid" });
// 오류 문구가 ko, en 에 있다
for (const c of ["header_source_invalid", "header_name_required", "header_name_too_long", "header_icon_type", "header_icon_size", "header_icon_square", "header_icon_upload"])
  for (const l of ["ko", "en"] as const) assert.ok(!t(l, `form.header.error.${c}` as never).startsWith("form.header"), `${l} ${c}`);
console.log("form-header ok", JSON.stringify(events[0].p_payload));
srv.close();
