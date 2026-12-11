// 여러 대화 상태 변경(모두 종료): 권한 없는 대화가 섞이면 그 대화는 바뀌지 않는다. 가짜 PostgREST 서버(메모리)에 실제 guard 코드를 붙인다. DB 불필요.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-mcp-bulk-status.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const S1 = "11111111-1111-1111-1111-111111111111", S2 = "22222222-2222-2222-2222-222222222222";
const V1 = "a1111111-1111-1111-1111-111111111111", V2 = "a2222222-2222-2222-2222-222222222222", V3 = "a3333333-3333-3333-3333-333333333333", VB = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const convs = [
  { id: V1, workspace_id: "wA", widget_id: S1, contact_id: "k", assignee_account_id: null },
  { id: V2, workspace_id: "wA", widget_id: S2, contact_id: "k", assignee_account_id: null }, // 이 계정의 권한 밖 사이트
  { id: V3, workspace_id: "wA", widget_id: S1, contact_id: "k", assignee_account_id: null },
  { id: VB, workspace_id: "wB", widget_id: S1, contact_id: "k", assignee_account_id: null }, // 다른 워크스페이스
];
const srv = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const u = new URL(req.url!, "http://x"), last = u.pathname.split("/").pop()!, body = raw ? JSON.parse(raw) : {};
    const eq = (k: string) => { const v = u.searchParams.get(k); return v?.startsWith("eq.") ? v.slice(3) : null; };
    const out = (v: unknown) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(v)); };
    if (last === "account_has_site_permission") return out(body.p_site === S1);
    if (last === "account_site_ids") return out([S1]);
    const row = last === "workspaces" ? { id: "wA", slug: "a", name: "A", theme: {}, settings: {}, owner_account_id: "own", deleted_at: null } : last === "accounts" ? { id: "u1", email: "u1@x.t", locale: "ko" } : null;
    if (row) return out((req.headers.accept ?? "").includes("object") ? row : [row]);
    if (last === "conversations") {
      const rows = convs.filter((c) => (!eq("id") || c.id === eq("id")) && c.workspace_id === eq("workspace_id") && (c.widget_id === S1));
      return out((req.headers.accept ?? "").includes("object") ? rows[0] ?? null : rows);
    }
    out([]);
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";
const { setStatusMany } = await import("../src/lib/mcp/guard");

const t = { tokenId: "t", workspaceId: "wA", accountId: "u1", keys: new Set(["conversation.read.all", "conversation.status"]) } as never;
const changed: string[] = [];
const r = await setStatusMany(t, [V1, V2, VB, V3, V1], async (id) => { changed.push(id); });
assert.deepEqual(r.updated, [V1, V3], "범위 안 대화만 바뀐다(중복은 한 번)");
assert.deepEqual(r.skipped, [V2, VB], "범위 밖 대화는 건너뛴다");
assert.deepEqual(changed, [V1, V3], "건너뛴 대화에는 apply 를 부르지 않는다");
srv.close();
console.log("mcp-bulk-status ok");
