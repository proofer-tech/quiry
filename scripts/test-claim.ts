// 임시 워크스페이스 연결 서버 로직 시험(코드 검증, 5회 잠금, 새/기존 워크스페이스, 도메인 충돌, 재사용 거절, 신고).
// 가짜 PostgREST(메모리)에 붙고 cmd_claim_* 는 같은 규칙을 JS 로 흉내 낸다. SQL 자체는 scripts/test-claim.sql 로 따로 확인한다.
// 실행: npx -y tsx --conditions=react-server scripts/test-claim.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

type R = Record<string, any>;
const T: Record<string, R[]> = { claimables: [], workspaces: [], widgets: [], conversations: [], reports: [] };
let n = 0;
const srv = createServer((req, res) => {
  let raw = ""; req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const u = new URL(req.url!, "http://x"); const last = u.pathname.split("/").pop()!; const single = (req.headers.accept ?? "").includes("object");
    const body = raw ? JSON.parse(raw) : null;
    const json = (v: unknown, status = 200, h: Record<string, string> = {}) => { res.writeHead(status, { "content-type": "application/json", ...h }); res.end(req.method === "HEAD" ? "" : JSON.stringify(v)); };
    const match = (row: R) => [...u.searchParams].every(([k, v]) => {
      if (["select", "limit", "order"].includes(k)) return true;
      if (v.startsWith("eq.")) return String(row[k]) === v.slice(3);
      if (v === "is.null") return row[k] == null;
      if (v === "not.is.null") return row[k] != null;
      if (v.startsWith("gte.")) return String(row[k]) >= v.slice(4);
      return true;
    });
    const err = (message: string) => json({ code: "P0001", message }, 400);
    if (u.pathname.includes("/rpc/")) {
      if (last === "create_claimable_workspace") {
        const id = `ws${++n}`, wid = `w${n}`; T.workspaces.push({ id, slug: body.p_slug }); T.widgets.push({ id: wid, key: body.p_widget_key, workspace_id: id, allowed_origins: body.p_origins, core_seen_at: null });
        return json({ workspace_id: id, widget_id: wid });
      }
      if (last === "cmd_claim_wrong") {
        const c = T.claimables.find((x) => x.id === body.p_id && !x.claimed_at)!; c.wrong_count = (c.wrong_count ?? 0) + 1;
        if (c.wrong_count >= body.p_max) c.locked_at ??= "now";
        return json({ wrong_count: c.wrong_count, locked: !!c.locked_at });
      }
      if (last === "cmd_claim_connect") {
        const c = T.claimables.find((x) => x.id === body.p_id)!;
        if (c.claimed_at) return err("claim_taken"); if (c.locked_at) return err("claim_locked");
        if (T.widgets.some((w) => w.workspace_id !== c.workspace_id && w.core_seen_at && w.allowed_origins.includes(c.origin))) return err("domain_taken");
        let dest = body.p_target as string | null;
        if (!dest) { if (T.workspaces.some((w) => w.slug === body.p_slug)) return json({ code: "23505", message: "dup" }, 409); dest = `ws${++n}`; T.workspaces.push({ id: dest, slug: body.p_slug, owner: body.p_account }); }
        const w = T.widgets.find((x) => x.id === c.widget_id)!;
        if (T.widgets.some((x) => x.workspace_id === dest && x.key === w.key)) return json({ code: "23505", message: "dup" }, 409);
        w.workspace_id = dest; T.conversations.filter((x) => x.workspace_id === c.workspace_id).forEach((x) => (x.workspace_id = dest));
        Object.assign(c, { claimed_at: "2026-12-23T00:00:00Z", claimed_workspace_id: dest, claimed_account_id: body.p_account, claimed_ip_hash: body.p_ip_hash });
        return json({ workspace_id: dest, slug: T.workspaces.find((x) => x.id === dest)!.slug, widget_id: w.id });
      }
      if (last === "cmd_claim_report") { T.reports.push(body); return json(null); }
      return json(null, 404);
    }
    if (last === "workspaces" || last === "widgets" || last === "conversations") {
      const rows = T[last].filter(match);
      return json(single ? rows[0] ?? null : rows, 200, { "content-range": `0-${Math.max(rows.length - 1, 0)}/${rows.length}` });
    }
    if (last === "claimables") {
      if (req.method === "POST") { const row = { ...body, claimed_at: null, retired_at: null, locked_at: null, wrong_count: 0 }; T.claimables.push(row); return json(single ? row : [row]); }
      if (req.method === "PATCH") { T.claimables.filter(match).forEach((c) => Object.assign(c, body)); return json(null); }
      const rows = T.claimables.filter(match);
      return json(single ? rows[0] ?? null : rows, 200, { "content-range": `0-${Math.max(rows.length - 1, 0)}/${rows.length}` });
    }
    json({}, 404);
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "test-secret";
process.env.PUBLIC_BASE_URL = "https://quiry.me";
const C = await import("../src/lib/claimable");
const { CLAIMABLE } = await import("../src/lib/claimable-config");

const make = async (origin: string, ip = "9.9.9.9") => {
  const r = await C.createClaimable({ origin }, ip); const b = r.body as Record<string, string>;
  const row = T.claimables.find((x) => x.origin === new URL(origin).origin)!;
  return { token: b.claim_url.split("/").pop()!, code: C.claimCode(row.id), row, tmp: b.workspace, site: b.site };
};
const allow = async () => true;
const deny = async () => false;

// 1) 코드 전에는 사이트 주소와 상태만 돌려준다
const a = await make("https://shop.lovable.app");
let r = await C.claimPeek(a.token);
assert.deepEqual(r.body, { state: "open", origin: "https://shop.lovable.app" });
assert.equal((await C.claimPeek("x".repeat(32))).status, 404);

// 2) 틀린 코드 5회: 4번까지 403(남은 횟수 감소), 5번째에 잠기고, 그 뒤에는 맞는 코드도 거절
const wrong = a.code === "000000" ? "111111" : "000000";
for (let i = 1; i < CLAIMABLE.maxWrongCodes; i++) {
  r = await C.claimVerify(a.token, wrong);
  assert.equal(r.status, 403); assert.equal((r.body as R).attempts_left, CLAIMABLE.maxWrongCodes - i);
}
assert.equal((await C.claimVerify(a.token, wrong)).status, 423, "5번째 오류에 잠기지 않았다");
assert.equal((await C.claimVerify(a.token, a.code)).status, 423, "잠긴 링크가 맞는 코드를 받았다");
assert.equal((await C.claimConnect(a.token, a.code, "acc1", { name: "N", slug: "shop" }, allow, "1.1.1.1")).status, 423);
assert.deepEqual((await C.claimPeek(a.token)).body, { state: "locked", origin: "https://shop.lovable.app" });
assert.equal(T.workspaces.some((w) => w.slug === "shop"), false, "잠긴 링크로 워크스페이스가 만들어졌다");

// 3) 새 워크스페이스로 연결: 코드 확인 후 연결, 받은 문의 이동, 설치 코드의 key 유지, 즉시 무효
const b = await make("https://b.vercel.app");
T.conversations.push({ id: "c1", workspace_id: b.row.workspace_id });
r = await C.claimVerify(b.token, b.code);
assert.equal(r.status, 200); assert.equal((r.body as R).received.conversations, 1);
r = await C.claimConnect(b.token, b.code, "acc1", { name: "비 가게", slug: "bshop" }, allow, "1.1.1.1");
assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal((r.body as R).workspace, "bshop"); assert.equal((r.body as R).site, b.site);
const dest = T.workspaces.find((w) => w.slug === "bshop")!;
assert.equal(T.conversations[0].workspace_id, dest.id, "문의가 옮겨지지 않았다");
assert.equal(T.widgets.find((w) => w.id === b.row.widget_id)!.workspace_id, dest.id);
assert.equal(b.row.claimed_account_id, "acc1"); assert.ok(b.row.claimed_at && b.row.claimed_ip_hash && b.row.claimed_ip_hash !== "1.1.1.1");
assert.equal(await C.claimedSlug(b.tmp), "bshop", "임시 주소가 고른 워크스페이스로 이어지지 않는다");
// 같은 링크 재호출: 이미 연결됨, 연결 시각만(계정과 워크스페이스는 숨김)
for (const call of [C.claimPeek(b.token), C.claimVerify(b.token, b.code), C.claimConnect(b.token, b.code, "acc2", { name: "X", slug: "xx" }, allow, "2.2.2.2")]) {
  const x = await call; const s = JSON.stringify(x.body);
  assert.ok(x.status === 200 || x.status === 409); assert.match(s, /claimed/); assert.match(s, /claimed_at/);
  assert.equal(/acc1|bshop|ws\d/.test(s), false, "연결한 계정이나 워크스페이스가 보인다");
}
assert.equal(T.workspaces.filter((w) => w.slug === "xx").length, 0);
// 신고 접수: 기록만
assert.equal((await C.claimReport(b.token, "내가 아니에요", "3.3.3.3")).status, 200);
assert.equal(T.reports.length, 1); assert.notEqual(T.reports[0].p_ip_hash, "3.3.3.3");
assert.equal((await C.claimReport(a.token, "x", "3.3.3.3")).status, 404, "연결되지 않은 링크에 신고가 접수됐다");

// 4) 기존 워크스페이스에 사이트로 연결: 권한 없으면 403, 있으면 사이트가 그 워크스페이스로
const c = await make("https://c.netlify.app");
assert.equal((await C.claimConnect(c.token, c.code, "acc1", { workspace: "bshop" }, deny, "1.1.1.1")).status, 403);
assert.equal(c.row.claimed_at, null);
r = await C.claimConnect(c.token, c.code, "acc1", { workspace: "bshop" }, allow, "1.1.1.1");
assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal((r.body as R).workspace, "bshop");
assert.equal(T.widgets.find((w) => w.id === c.row.widget_id)!.workspace_id, dest.id);

// 5) 도메인 충돌: 다른 워크스페이스에서 확인된(코어가 보고한) 사이트의 도메인이면 거절
const d = await make("https://taken.pages.dev");
T.widgets.push({ id: "wx", key: "taken", workspace_id: "other", allowed_origins: ["https://taken.pages.dev"], core_seen_at: "2026-12-01" });
r = await C.claimConnect(d.token, d.code, "acc1", { workspace: "bshop" }, allow, "1.1.1.1");
assert.equal(r.status, 409); assert.equal((r.body as R).error, "domain_taken"); assert.equal(d.row.claimed_at, null);
r = await C.claimConnect(d.token, d.code, "acc1", { name: "T", slug: "tshop" }, allow, "1.1.1.1");
assert.equal((r.body as R).error, "domain_taken");

// 6) 입력 검증: 예약 주소, tmp- 접두, 6자리 아닌 코드
const e = await make("https://e.github.io");
assert.equal((await C.claimConnect(e.token, e.code, "acc1", { name: "E", slug: "console" }, allow, "")).status, 400);
assert.equal((await C.claimConnect(e.token, e.code, "acc1", { name: "E", slug: "tmp-abcdef" }, allow, "")).status, 400);
assert.equal((await C.claimVerify(e.token, 123456)).status, 403);
console.log("ok");
process.exit(0);
