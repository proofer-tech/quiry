import "server-only";
import { z } from "zod";
import { db, must } from "../db";
import { siteInstallStatus } from "../install-status";
import { csvOf, customerNames, filterFromArgs, filteredResponses } from "../form-responses";
import { STATES } from "../forms-filter";
import { canSiteMcp, mcpCtx, notFound, requireKey, T, tokOf, json, denied, type Srv, type Tok } from "./guard";

const FILTER = {
  statuses: z.array(z.enum(["open", "snoozed", "closed"])).optional().describe(T("mcp.formResponses.param.filter")),
  reply: z.enum(["need", "done"]).optional(),
  states: z.array(z.string()).optional(), // 옛 이름. 받아서 오류로 알린다(조용히 무시하면 필터가 풀린 채 전부 돌려준다)
  customer: z.enum(["linked", "unverified"]).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  answers: z.record(z.string(), z.array(z.string())).optional(),
  text: z.record(z.string(), z.string()).optional(),
  q: z.string().max(200).default(""),
};

const STALE = { isError: true, content: [{ type: "text" as const, text: "states 는 없어졌어요. 받은 문의 필터와 같게 statuses(open, snoozed, closed)와 reply(need, done)를 쓰세요." }] };

// 설문 하나를 읽을 수 있는지: 같은 워크스페이스, 그 설문 사이트의 form.response.read. 밖이면 없는 설문과 같다
async function formFor(t: Tok, id: string) {
  const f = must(await db().from("forms").select("id,widget_id").eq("id", id).eq("workspace_id", t.workspaceId).maybeSingle()) as { id: string; widget_id: string } | null;
  return f && (await canSiteMcp(t, "form.response.read", f.widget_id)) ? f : null;
}

export function registerFormResponses(server: Srv) {
  server.registerTool("list_form_responses", {
    title: T("mcp.listFormResponses.title"), description: T("mcp.listFormResponses.description"),
    inputSchema: z.object({ form_id: z.string().uuid(), ...FILTER, page: z.number().int().min(1).default(1), per_page: z.number().int().min(1).max(200).default(50) }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "form.response.read");
    if (no) return no;
    if (a.states) return STALE;
    const f = await formFor(t, a.form_id);
    if (!f) return notFound();
    const c = await mcpCtx(t);
    const { rows, total_all } = await filteredResponses(c, f.id, filterFromArgs(a), a.q, t.keys.has("contact.pii.read"));
    const shown = rows.slice((a.page - 1) * a.per_page, a.page * a.per_page);
    const names = await customerNames(c, shown);
    return json({ total: rows.length, total_all, page: a.page, per_page: a.per_page, responses: shown.map((r) => ({
      id: r.id, submitted_at: r.submitted_at, answers: r.answers, conversation_id: r.conversation_id, conversation_status: STATES.find(([s]) => s === r.state)?.[0] ?? null, conversation_reply: r.reply || null,
      contact_id: r.contact_id && r.contact_verified && names.has(r.contact_id) ? r.contact_id : null, contact: r.contact_id && r.contact_verified ? names.get(r.contact_id) ?? null : null, contact_verified: r.contact_verified,
    })) });
  });

  server.registerTool("export_form_responses_csv", {
    title: T("mcp.exportFormResponsesCsv.title"), description: T("mcp.exportFormResponsesCsv.description"),
    inputSchema: z.object({ form_id: z.string().uuid(), ...FILTER }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "form.response.read");
    if (no) return no;
    if (a.states) return STALE;
    const f = await formFor(t, a.form_id);
    if (!f) return notFound();
    const c = await mcpCtx(t);
    const { qs, rows } = await filteredResponses(c, f.id, filterFromArgs(a), a.q, t.keys.has("contact.pii.read"));
    return json({ rows: rows.length, csv: csvOf(qs, rows, await customerNames(c, rows)) });
  });

  server.registerTool("get_form_install_status", {
    title: T("mcp.getFormInstallStatus.title"), description: T("mcp.getFormInstallStatus.description"),
    inputSchema: z.object({ site_id: z.string().uuid() }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    if (!(await canSiteMcp(t, "form.read", a.site_id))) return denied("form.read");
    const st = await siteInstallStatus(await mcpCtx(t), a.site_id);
    return st ? json(st) : notFound();
  });
}
