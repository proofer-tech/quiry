// 임시 워크스페이스 기한, 한도, 자동 응답, 정리 시험. 가짜 PostgREST(메모리)에 붙인다. DB 불필요.
// 실행: npx -y tsx --conditions=react-server scripts/test-claimable-limits.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

type R = Record<string, unknown>;
const T: Record<string, R[]> = { claimables: [], conversations: [], form_responses: [], widgets: [], workspaces: [], deletion_log: [] };
const srv = createServer((req, res) => {
  let raw = ""; req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const u = new URL(req.url!, "http://x"); const parts = u.pathname.split("/"); const last = parts.pop()!;
    const single = (req.headers.accept ?? "").includes("object"); const body = raw ? JSON.parse(raw) : null;
    const send = (v: unknown, h: Record<string, string> = {}) => { res.writeHead(200, { "content-type": "application/json", ...h }); res.end(req.method === "HEAD" ? "" : JSON.stringify(v)); };
    if (u.pathname.includes("/storage/")) return send([]);
    const rows = T[last];
    if (!rows) { res.statusCode = 404; return send({}); }
    const match = (r: R) => [...u.searchParams].every(([k, v]) => {
      if (["select", "limit", "order"].includes(k)) return true;
      if (v.startsWith("eq.")) return String(r[k]) === v.slice(3);
      if (v === "is.null") return r[k] == null;
      if (v === "not.is.null") return r[k] != null;
      if (v.startsWith("lt.")) return String(r[k]) < v.slice(3);
      return true;
    });
    if (req.method === "POST") { const row = { ...body }; rows.push(row); return send(single ? row : [row]); }
    if (req.method === "PATCH") { rows.filter(match).forEach((r) => Object.assign(r, body)); return send(null); }
    if (req.method === "DELETE") { const hit = rows.filter(match); T[last] = rows.filter((r) => !hit.includes(r)); if (last === "workspaces") for (const c of T.claimables) if (hit.some((h) => h.id === c.workspace_id)) c.workspace_id = null; return send(null, { "content-range": `*/${hit.length}` }); }
    let out = rows.filter(match);
    const lim = u.searchParams.get("limit"); if (lim) out = out.slice(0, +lim);
    send(single ? out[0] ?? null : out, { "content-range": `0-${Math.max(out.length - 1, 0)}/${out.length}` });
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";
const L = await import("../src/lib/claimable-limits");
const { CLAIMABLE } = await import("../src/lib/claimable-config");
const { t } = await import("../src/lib/i18n");

const day = 86400_000;
const mk = (n: string, expiresIn: number, extra: R = {}) => {
  T.workspaces.push({ id: n }); T.claimables.push({ id: `c-${n}`, workspace_id: n, created_at: "2026-12-01", expires_at: new Date(Date.now() + expiresIn).toISOString(), claimed_at: null, retired_at: null, purged_at: null, ...extra });
  return { id: n, slug: `tmp-${n}` };
};
const live = mk("a", 3 * day), old = mk("b", -day), done = mk("c", -day, { claimed_at: "2026-12-02" });
const plain = { id: "p", slug: "my-team" };

// 기한
assert.equal(await L.claimableState(live), "open");
assert.equal(await L.claimableState(old), "expired");
assert.equal(await L.claimableState(done), "none"); // 연결된 것은 기한과 무관
assert.equal(await L.claimableState(plain), "none"); // tmp- 가 아니면 DB 를 읽지 않는다

// 한도: 문의 50, 응답 100, 사이트 1
const fill = (table: string, ws: string, n: number) => { for (let i = 0; i < n; i++) T[table].push({ id: `${table}${i}`, workspace_id: ws }); };
fill("conversations", "a", CLAIMABLE.limits.newConversations - 1);
assert.equal(await L.conversationLimitReached(live), false);
fill("conversations", "a", 1);
assert.equal(await L.conversationLimitReached(live), true);
fill("form_responses", "a", CLAIMABLE.limits.formResponses - 1);
assert.equal(await L.formResponseLimitReached(live), false);
fill("form_responses", "a", 1);
assert.equal(await L.formResponseLimitReached(live), true);
assert.equal(await L.siteLimitReached(live), false);
fill("widgets", "a", 1);
assert.equal(await L.siteLimitReached(live), true);
fill("conversations", "p", 999);
assert.equal(await L.conversationLimitReached(plain), false); // 임시가 아니면 한도 없음
fill("conversations", "c", 999);
assert.equal(await L.conversationLimitReached(done), false); // 연결된 뒤에는 한도 없음

// 자동 응답: 임시 기간에만, 사전의 한 줄
const sent: R[] = [];
const bot = async (a: R) => { sent.push(a); };
await L.autoReplyIfClaimable(live, "d1", "cv1", (k) => t("ko", k), bot as never);
await L.autoReplyIfClaimable(plain, "d1", "cv2", (k) => t("ko", k), bot as never);
await L.autoReplyIfClaimable(old, "d1", "cv3", (k) => t("ko", k), bot as never);
assert.equal(sent.length, 1);
assert.equal(sent[0].p_conversation, "cv1");
assert.equal(sent[0].p_body, "문의가 접수됐어요. 사이트 운영자가 확인하면 답해 드려요.");

// 정리: 기한 지난 연결 전 임시만 지우고 연결 기록은 남긴다
assert.equal(await L.purgeExpiredClaimables(), 1);
assert.deepEqual(T.workspaces.map((w) => w.id).sort(), ["a", "c"]);
const b = T.claimables.find((c) => c.id === "c-b")!;
assert.ok(b.purged_at && b.retired_at && b.workspace_id == null);
assert.equal(await L.purgeExpiredClaimables(), 0); // 다시 돌려도 그대로
console.log("ok");
process.exit(0);
