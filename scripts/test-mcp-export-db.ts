// MCP 내보내기와 콘솔의 같은 규칙 시험: Free 조각 이어 받기, 하루 두 번째 시작 거절, 콘솔에서 시작한 내보내기를 MCP 로 이어 받기, Partner 무제한, 첨부 정보, CSV 조각.
// 계정은 로컬 QA DB 의 첫 accounts 행을 쓴다(아래 ACCOUNT).
// 실행(로컬 QA DB): SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SECRET_KEY=<로컬 secret> npx -y tsx --conditions=react-server scripts/test-mcp-export-db.ts
import assert from "node:assert/strict";
import { db, must } from "../src/lib/db";
import { deleteWorkspaceData, startExport } from "../src/lib/privacy";
import { registerExport } from "../src/lib/mcp/export";

if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(process.env.SUPABASE_URL ?? "")) throw new Error("local SUPABASE_URL only");
const FREE = "44444444-4444-4444-8444-444444444444", PARTNER = "55555555-5555-4555-8555-555555555555";
const tools: Record<string, (a: unknown, c: unknown) => Promise<{ isError?: boolean; content: { text: string }[] }>> = {};
registerExport({ registerTool: (n: string, _d: unknown, h: never) => { tools[n] = h; } } as never);
const ctx = (ws: string) => ({ http: { authInfo: { extra: { tok: { tokenId: "t", workspaceId: ws, accountId: "2dafbda6-54d1-4300-8df3-e3def9a2bc5e", keys: new Set(["workspace.export"]) } } } } });
const call = async (ws: string, name: string, a: object = {}) => tools[name](a, ctx(ws));
const wipe = async (ws: string) => { await deleteWorkspaceData(ws, null); };

async function seed(ws: string, slug: string, plan: string) {
  await wipe(ws);
  must(await db().from("workspaces").insert({ id: ws, slug, name: slug, plan }).select("id"));
  const c = must(await db().from("contacts").insert(Array.from({ length: 5 }, (_, i) => ({ workspace_id: ws, name: `c${i}` }))).select("id")) as { id: string }[];
  const conv = (must(await db().from("conversations").insert({ workspace_id: ws, contact_id: c[0].id }).select("id").single()) as { id: string }).id;
  must(await db().from("messages").insert({ workspace_id: ws, conversation_id: conv, sender_type: "contact", body: "", attachments: [{ type: "file", path: `${ws}/${conv}/${crypto.randomUUID()}-a.txt`, name: "a.txt", size: 5, mime: "text/plain" }] }).select("id"));
  return conv;
}
async function drain(ws: string, first: { part: number; next_cursor: string | null }) {
  let r = first, parts = [first.part];
  while (r.next_cursor) { r = JSON.parse((await call(ws, "export_workspace", { cursor: r.next_cursor })).content[0].text); parts.push(r.part); }
  return parts;
}
try {
  const conv = await seed(FREE, "mcp-exp-free", "free");
  const a = await call(FREE, "export_workspace");
  assert.ok(!a.isError, a.content[0].text);
  const p1 = JSON.parse(a.content[0].text);
  assert.equal(p1.part, 1); assert.ok(p1.total_parts >= 2 && p1.next_cursor);
  // 둘째 시작은 거절되고 이어 받을 cursor 를 알려 준다
  const b = await call(FREE, "export_workspace");
  assert.ok(b.isError && b.content[0].text.startsWith("export_daily_limit:"), b.content[0].text);
  assert.ok(b.content[0].text.includes(p1.next_cursor), "limit text carries resume cursor");
  // 조각을 끝까지 이어 받고 첨부 정보를 본다
  const parts = await drain(FREE, p1);
  assert.deepEqual(parts, Array.from({ length: p1.total_parts }, (_, i) => i + 1));
  const msgPart = JSON.parse((await call(FREE, "export_workspace", { cursor: p1.next_cursor.split(".")[0] + "." + p1.total_parts })).content[0].text);
  assert.equal(msgPart.table, "messages");
  const att = msgPart.rows[0].attachments[0];
  assert.ok(att.name === "a.txt" && att.size === 5 && att.conversation_id === conv && att.download.path.endsWith("/attachment-url"), JSON.stringify(att));
  assert.ok(!msgPart.next_cursor);
  // 순서 위반과 잘못된 cursor
  assert.ok((await call(FREE, "export_workspace", { cursor: "bad" })).isError);
  // 콘솔에서 시작한 내보내기를 MCP 로 이어 받기(다른 워크스페이스 id 로는 안 열린다)
  await wipe(FREE); await seed(FREE, "mcp-exp-free", "free");
  const exp = await startExport(FREE, { type: "operator", id: null }, "chunks");
  const c1 = await call(FREE, "export_workspace", { cursor: `${exp.id}.1` });
  assert.ok((await call(FREE, "export_workspace", { cursor: `${exp.id}.3` })).isError, "order violation");
  assert.ok(!c1.isError && JSON.parse(c1.content[0].text).total_parts === exp.chunks, c1.content[0].text);
  assert.ok((await call(FREE, "export_workspace")).isError, "console start counts for MCP");
  // Partner: 하루 제한 없음, 첨부 경로는 export file 경로
  await seed(PARTNER, "mcp-exp-partner", "partner");
  for (let i = 0; i < 2; i++) assert.ok(!(await call(PARTNER, "export_workspace")).isError, "partner start " + i);
  // CSV: 상한 안이면 한 번에, cursor 로 이어 받기
  const csv = await call(PARTNER, "export_contacts_csv");
  assert.equal(csv.content.length, 1); assert.equal(csv.content[0].text.trim().split("\r\n").length, 6);
  assert.ok((await call(PARTNER, "export_contacts_csv", { cursor: "99" })).isError);
  console.log("ok");
} finally { await wipe(FREE); await wipe(PARTNER); }
