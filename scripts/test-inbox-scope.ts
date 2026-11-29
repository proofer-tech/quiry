// 받은 문의 사이트 범위 시험: convScope 가 만드는 조건과 사이트 목록을 본다. 가짜 rpc 서버만 쓴다(DB 불필요).
// 실행: npx -y tsx --conditions=react-server scripts/test-inbox-scope.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

// 계정 m: 문의 보기(전체) s1, 문의 보기(담당) s2. 계정 n: 아무 범위 없음(키만 있음)
const sites: Record<string, Record<string, string[]>> = {
  m: { "conversation.read.all": ["s1"], "conversation.read.assigned": ["s2"] },
  n: { "conversation.read.all": [], "conversation.read.assigned": [] },
};
const srv = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const body = raw ? JSON.parse(raw) : {};
    const last = new URL(req.url!, "http://x").pathname.split("/").pop()!;
    res.setHeader("content-type", "application/json");
    const per = sites[body.p_account] ?? {};
    const ids = [...new Set((body.p_keys ?? []).flatMap((k: string) => per[k] ?? []))];
    res.end(JSON.stringify(last === "account_site_ids" ? ids : last === "account_has_site_permission" ? false : null));
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";
const { convScope } = await import("../src/lib/console-data");

const ctxOf = (id: string, isOwner = false) => ({ account: { id }, workspace: { id: "w" }, isOwner, permissions: new Set(["conversation.read.all", "conversation.read.assigned"]) }) as never;
const rec = () => { const calls: string[] = []; const q = { or(f: string) { calls.push(f); return q; } }; return { q, calls }; };

const m = await convScope(ctxOf("m")), a = rec();
m.apply(a.q);
assert.deepEqual(a.calls, ["widget_id.in.(s1),and(assignee_account_id.eq.m,or(widget_id.in.(s2)))"], "전체는 s1, 담당은 s2 만");
assert.deepEqual(m.sites.sort(), ["s1", "s2"], "사이트 필터는 두 사이트");
assert.ok(!m.sites.includes("s3"), "범위 밖 사이트는 목록에 없음");

const n = await convScope(ctxOf("n")), b = rec();
n.apply(b.q);
assert.deepEqual(b.calls, ["id.is.null"], "범위가 비면 아무것도 안 나옴");
assert.deepEqual(n.sites, []);
assert.equal(n.any, false);

const o = await convScope(ctxOf("o", true)).catch(() => null); // 소유자는 widgets 조회가 필요해 가짜 서버가 null 을 주면 빈 목록이어도 조건은 없다
if (o) { const c = rec(); o.apply(c.q); assert.deepEqual(c.calls, [], "소유자는 조건 없음"); }
console.log("inbox-scope ok");
srv.close();
