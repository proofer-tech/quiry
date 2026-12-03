// 설문 권한 4개 시험. 작은 가짜 PostgREST 서버(메모리)에 실제 form-ops.ts, site-scope.ts 를 붙인다. DB 불필요.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-form-perms.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";

const FORM = "11111111-1111-1111-1111-111111111111", SITE = "22222222-2222-2222-2222-222222222222";
const writes: string[] = [];
const srv = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const u = new URL(req.url!, "http://x");
    const last = u.pathname.split("/").pop()!;
    const json = (v: unknown) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(v)); };
    if (u.pathname.includes("/rpc/")) return json(true); // 사이트 범위는 모두 통과로 두고, 키는 ctx.permissions 가 가른다
    if (last === "forms" && req.method === "GET") return json({ id: FORM, widget_id: SITE, status: "open" });
    if (last === "forms") { writes.push(req.method!); return json({ id: FORM }); }
    json(null);
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";

const { canSite, Forbidden } = await import("../src/lib/site-scope");
const { formOp } = await import("../src/lib/form-ops");
const ctxOf = (keys: string[]) => ({ account: { id: "a" }, workspace: { id: "w" }, isOwner: false, permissions: new Set(keys), can: (k: string) => keys.includes(k) }) as never;
const reader = ctxOf(["form.read"]);

// form.read 만 있으면: 보기는 되고 응답 보기, 편집, 보관, 지우기는 서버가 거부하고 쓰기도 없다
assert.equal(await canSite(reader, "form.read", SITE), true);
assert.equal(await canSite(reader, "form.response.read", SITE), false, "응답 보기 거부(응답 표와 CSV 가 이 키로 판정)");
assert.equal(await canSite(reader, "form.manage", SITE), false, "만들기 거부");
for (const op of ["form-save", "form-settings", "form-access", "form-archive", "form-delete"]) {
  await assert.rejects(formOp(reader, op, { form_id: FORM, questions: [] }), Forbidden, op);
}
assert.deepEqual(writes, [], "거부된 요청은 쓰지 않는다");

// 지우기는 form.delete 가 따로 있어야 하고, form.manage 로는 못 지운다
await assert.rejects(formOp(ctxOf(["form.manage"]), "form-delete", { form_id: FORM }), Forbidden);
assert.equal((await formOp(ctxOf(["form.delete"]), "form-delete", { form_id: FORM }))?.status, 200);
assert.equal((await formOp(ctxOf(["form.manage"]), "form-archive", { form_id: FORM }))?.status, 200);
assert.deepEqual(writes, ["DELETE", "PATCH"]);

// 응답 표와 CSV 와 만들기 서버 액션은 같은 키로 막는다(Next 라우트라 여기서 부르지 못해 소스로 고정)
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
for (const p of ["src/app/form/[ws]/f/[id]/responses/page.tsx", "src/app/form/[ws]/f/[id]/responses/csv/route.ts"]) assert.match(src(p), /form\.response\.read/, p);
assert.match(src("src/app/form/actions.ts"), /form\.manage/);
console.log("form-perms ok");
srv.close();
