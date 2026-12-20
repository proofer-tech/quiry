import "server-only";
import { loadPlanTable } from "../plan-load";
import { hasFeature } from "../plan-table";
import { z } from "zod";
import { db } from "../db";
import { importLocale } from "../import";
import { contactsCsv, exportContacts, exportChunk, getExport, nextChunkOf, recentExport, startExport } from "../privacy";
import { auditMcp, convInScope, err, json, notFound, logProcessingMcp, requireAnyKey, requireKey, T, tokOf, type Srv, type Tok } from "./guard";

// 응답 상한(문자 수). MCP 응답은 모델 컨텍스트로 들어가므로 콘솔 파일 내려받기와 달리 상한을 둔다.
export const EXPORT_CAP = 200_000;
const READ = ["conversation.read.all", "conversation.read.assigned"];

// 두 내보내기는 콘솔 /export 와 같은 키(workspace.export), 같은 기록(audit workspace.exported, 처리 기록 contact.export)이다.
// 콘솔 내보내기는 워크스페이스 전체이고 사이트 범위가 없으므로 여기도 같다.
async function record(t: Tok, format: "json" | "csv", contacts: number, messages: number, extra: Record<string, unknown> = {}) {
  await auditMcp(t, "workspace.exported", "workspace", t.workspaceId, { format, contacts, messages, ...extra });
  await logProcessingMcp(t, "contact.export", { type: "workspace", id: t.workspaceId }, { format, contacts });
}

export function registerExport(server: Srv) {
  // 콘솔과 같은 조각, 같은 cutoff 와 커서, 같은 하루 1회 카운터(events workspace.export_started)를 쓴다.
  // Free: 시작은 하루 1회, 시작한 내보내기는 24시간 안에 next_cursor 로 이어 받는다. Business: 횟수 제한 없이 조각을 받는다.
  server.registerTool("export_workspace", {
    title: T("mcp.exportWorkspace.title"),
    description: T("mcp.exportWorkspace.description"),
    inputSchema: z.object({ cursor: z.string().max(80).optional().describe(T("mcp.exportWorkspace.param.cursor")) }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "workspace.export");
    if (no) return no;
    const ws = (await db().from("workspaces").select("slug,name,plan,plan_override").eq("id", t.workspaceId).maybeSingle()).data as { slug: string; name: string; plan?: string; plan_override?: unknown } | null;
    if (!ws) return notFound();
    await loadPlanTable();
    const partner = hasFeature(ws, "bulk_export");
    if (!partner) return err(T("export.businessOnly"));
    const actor = { type: "operator", id: t.accountId };
    let exp, n = 1;
    if (a.cursor) {
      const [id, num] = a.cursor.split(".");
      n = Number(num);
      exp = Number.isInteger(n) && n >= 1 ? await getExport(t.workspaceId, id) : null;
      if (!exp) return err(T("export.cursorInvalid"));
    } else {
      const prev = partner ? null : await recentExport(t.workspaceId);
      if (prev) {
        const next = await nextChunkOf(t.workspaceId, prev.id);
        return err(T("export.dailyLimit", { cursor: next ? `${prev.id}.${next}` : T("export.allReceived") }));
      }
      exp = await startExport(t.workspaceId, actor, "chunks");
      await record(t, "json", 0, 0, { export_id: exp.id, chunks: exp.chunks });
    }
    const r = await exportChunk(t.workspaceId, exp, n, actor, { sequential: !partner });
    if (!r.ok) return err(T(`export.${r.error}`));
    const rows = r.key === "messages" ? r.rows.map((m) => ({ ...m, attachments: withDownloads(m, ws.slug, exp.id, partner) })) : r.rows;
    return json({
      workspace: { slug: ws.slug, name: ws.name }, exported_at: r.exported_at,
      part: r.n, total_parts: r.total, next_cursor: r.done ? null : `${exp.id}.${r.n + 1}`, table: r.key, rows,
    });
  });

  // 첨부 정보: 이름, 대화, 크기와 파일마다 받는 경로. Free 는 문의함의 attachment-url, Business 는 내보내기 파일 경로(콘솔 로그인 필요).
  function withDownloads(m: Record<string, unknown>, slug: string, exportId: string, partner: boolean) {
    if (!Array.isArray(m.attachments)) return m.attachments;
    return (m.attachments as Record<string, unknown>[]).map((x) => typeof x?.path !== "string" ? x : {
      ...x, conversation_id: m.conversation_id,
      download: partner
        ? { method: "GET", path: `/api/console/${slug}/export?id=${exportId}&file=${encodeURIComponent(x.path)}` }
        : { method: "POST", path: `/api/console/${slug}/attachment-url`, body: { conversation_id: m.conversation_id, path: x.path } },
    });
  }

  // 고객 CSV 는 제한 없음. 응답 한계(EXPORT_CAP)를 넘으면 고객 줄 단위로 조각을 나누고 cursor(시작 줄)로 이어 받는다.
  server.registerTool("export_contacts_csv", {
    title: T("mcp.exportContactsCsv.title"),
    description: T("mcp.exportContactsCsv.description", { cap: String(EXPORT_CAP) }),
    inputSchema: z.object({ cursor: z.string().regex(/^\d{1,9}$/).optional().describe(T("mcp.exportContactsCsv.param.cursor")) }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "workspace.export");
    if (no) return no;
    const data = await exportContacts(t.workspaceId);
    const start = Number(a.cursor ?? 0);
    if (start >= data.contacts.length && start > 0) return err(T("export.cursorInvalid"));
    const loc = await importLocale(t.workspaceId);
    if (!a.cursor) await record(t, "csv", data.contacts.length, 0);
    // ponytail: 반으로 줄이며 상한에 맞춘다. 고객이 아주 많으면 이진 탐색으로 바꾼다.
    let n = data.contacts.length - start, text = "";
    for (;;) {
      const ids = new Set(data.contacts.slice(start, start + n).map((c) => String(c.id)));
      text = contactsCsv({ ...data, contacts: data.contacts.slice(start, start + n), identities: data.identities.filter((i) => ids.has(String(i.contact_id))) }, loc);
      if (text.length <= EXPORT_CAP || n <= 1) break;
      n = Math.floor(n / 2);
    }
    const content = [{ type: "text" as const, text }];
    const end = start + n;
    if (end < data.contacts.length) content.push({ type: "text" as const, text: T("export.csvNext", { end: String(end), total: String(data.contacts.length) }) });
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
