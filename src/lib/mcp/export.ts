import "server-only";
import { z } from "zod";
import { db } from "../db";
import { contactsCsv, exportWorkspace } from "../privacy";
import { auditMcp, convInScope, json, notFound, logProcessingMcp, requireAnyKey, requireKey, T, tokOf, type Srv, type Tok } from "./guard";

// 응답 상한(문자 수). MCP 응답은 모델 컨텍스트로 들어가므로 콘솔 파일 내려받기와 달리 상한을 둔다.
export const EXPORT_CAP = 200_000;
const READ = ["conversation.read.all", "conversation.read.assigned"];

// JSON 내보내기: 상한을 넘으면 가장 큰 표부터 앞쪽 행만 남긴다. 반드시 유효한 JSON 으로 돌려준다.
// ponytail: 앞쪽 행만 남긴다. 전체가 필요하면 콘솔 내보내기를 쓴다. 필요해지면 표별 커서(offset) 인자를 더한다.
export function capExport(data: Record<string, unknown[]>, head: Record<string, unknown>, cap = EXPORT_CAP) {
  const total = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length]));
  const keep = { ...total };
  const build = () => {
    const rows = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.slice(0, keep[k])]));
    const truncated = Object.keys(total).some((k) => keep[k] < total[k]);
    return { text: JSON.stringify({ ...head, truncated, total, included: { ...keep }, ...rows }), truncated };
  };
  let out = build();
  while (out.text.length > cap) {
    const big = Object.keys(keep).sort((a, b) => keep[b] - keep[a])[0];
    if (keep[big] === 0) break;
    keep[big] = Math.floor(keep[big] / 2);
    out = build();
  }
  return out;
}

// CSV 는 줄 경계에서 자른다. 잘렸으면 호출자가 별도 안내 블록을 붙인다.
export function capCsv(csv: string, cap = EXPORT_CAP) {
  if (csv.length <= cap) return { text: csv, truncated: false };
  const cut = csv.lastIndexOf("\r\n", cap - 2);
  return { text: csv.slice(0, cut > 0 ? cut + 2 : cap), truncated: true };
}

// 두 내보내기는 콘솔 /export 와 같은 키(workspace.export), 같은 기록(audit workspace.exported, 처리 기록 contact.export)이다.
// 콘솔 내보내기는 워크스페이스 전체이고 사이트 범위가 없으므로 여기도 같다.
async function record(t: Tok, format: "json" | "csv", contacts: number, messages: number) {
  await auditMcp(t, "workspace.exported", "workspace", t.workspaceId, { format, contacts, messages });
  await logProcessingMcp(t, "contact.export", { type: "workspace", id: t.workspaceId }, { format, contacts });
}

export function registerExport(server: Srv) {
  server.registerTool("export_workspace", {
    title: T("mcp.exportWorkspace.title"),
    description: T("mcp.exportWorkspace.description", { cap: String(EXPORT_CAP) }),
    inputSchema: z.object({}),
  }, async (_a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "workspace.export");
    if (no) return no;
    const data = await exportWorkspace(t.workspaceId);
    await record(t, "json", data.contacts.length, data.messages.length);
    const ws = (await db().from("workspaces").select("slug,name").eq("id", t.workspaceId).maybeSingle()).data;
    const { text } = capExport(data, { workspace: ws, exported_at: new Date().toISOString() });
    return { content: [{ type: "text" as const, text }] };
  });

  server.registerTool("export_contacts_csv", {
    title: T("mcp.exportContactsCsv.title"),
    description: T("mcp.exportContactsCsv.description", { cap: String(EXPORT_CAP) }),
    inputSchema: z.object({}),
  }, async (_a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "workspace.export");
    if (no) return no;
    const data = await exportWorkspace(t.workspaceId);
    await record(t, "csv", data.contacts.length, data.messages.length);
    const { text, truncated } = capCsv(contactsCsv(data));
    const content = [{ type: "text" as const, text }];
    if (truncated) content.push({ type: "text" as const, text: T("mcp.export.truncated", { cap: String(EXPORT_CAP), total: String(data.contacts.length) }) });
    return { content };
  });

  // 접속 표시: 콘솔 presence 와 같은 operator_presence 행. 콘솔처럼 보이는 문의(사이트와 담당 범위)여야 하고 기록과 이벤트는 없다.
  server.registerTool("set_presence", {
    title: T("mcp.setPresence.title"),
    description: T("mcp.setPresence.description"),
    inputSchema: z.object({ conversation_id: z.string().uuid() }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireAnyKey(t, READ);
    if (no) return no;
    const c = await convInScope(t, a.conversation_id, "id");
    if (!c) return notFound();
    await db().from("operator_presence").upsert({ account_id: t.accountId, conversation_id: a.conversation_id, workspace_id: t.workspaceId, last_seen_at: new Date().toISOString() }, { onConflict: "account_id,conversation_id" });
    return json({ ok: true });
  });

  server.registerTool("clear_presence", {
    title: T("mcp.clearPresence.title"),
    description: T("mcp.clearPresence.description"),
    inputSchema: z.object({ conversation_id: z.string().uuid() }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireAnyKey(t, READ);
    if (no) return no;
    const c = await convInScope(t, a.conversation_id, "id");
    if (!c) return notFound();
    await db().from("operator_presence").delete().eq("account_id", t.accountId).eq("conversation_id", a.conversation_id);
    return json({ ok: true });
  });
}
