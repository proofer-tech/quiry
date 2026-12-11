import "server-only";
import { z } from "zod";
import { db, must } from "../db";
import { accountSiteIds, Forbidden } from "../site-scope";
import { formOp } from "../form-ops";
import { t as tr } from "../i18n";
import { denied, err, json, mcpCtx, notFound, requireAnyKey, requireKey, T, tokOf, type Srv, type Tok } from "./guard";

// 설문 도구. 한도(form_limit), 잠김(form_closed:locked), 검증은 콘솔과 같은 formOp(form-ops.ts)를 부른다.
const READ = ["form.read", "form.manage"];
const Q = z.object({
  key: z.string(), kind: z.enum(["name", "email", "phone", "short_text", "long_text", "single_choice", "multi_choice"]), label: z.string(),
  required: z.boolean().optional(), hidden: z.boolean().optional(),
  placeholder: z.string().optional(), help_text: z.string().optional(), options: z.array(z.string()).optional(),
  max_length: z.number().int().nullable().optional(), display: z.enum(["buttons", "select"]).optional(), max_choices: z.number().int().nullable().optional(), allow_other: z.boolean().optional(),
});
const SETTINGS = z.object({
  done_message: z.string().optional(), popup_close_seconds: z.number().int().nullable().optional(), verify_contact: z.boolean().optional(),
  one_per_person: z.boolean().optional(), allow_draft: z.boolean().optional(), notify_mode: z.enum(["site", "custom"]).optional(),
  notify_config: z.object({ enabled: z.boolean().optional(), customer_email: z.boolean().optional(), customer_sms: z.boolean().optional() }).optional(),
});
const COLS = "id,widget_id,title,status,submit_by,done_message,popup_close_seconds,verify_contact,one_per_person,allow_draft,notify_mode,notify_config,header_source,header_name,header_icon,created_at,archived_at";
type FormRow = { id: string; widget_id: string; status: string; [k: string]: unknown };

// 읽기 범위: 키가 있는 사이트의 설문만. 밖이면 없는 설문과 같다
async function readable(t: Tok, id: string): Promise<FormRow | null> {
  const f = must(await db().from("forms").select(COLS).eq("id", id).eq("workspace_id", t.workspaceId).maybeSingle()) as FormRow | null;
  if (!f) return null;
  const ids = await accountSiteIds(await mcpCtx(t), READ.filter((k) => t.keys.has(k)));
  return ids.includes(f.widget_id) ? f : null;
}

async function run(t: Tok, key: string, op: string, body: Record<string, unknown>) { // 감사 기록(form.* 이벤트)은 formOp 가 via: mcp 와 함께 남긴다
  const no = requireKey(t, key);
  if (no) return no;
  let r;
  try { r = await formOp(await mcpCtx(t), op, { ...body, _meta: { via: "mcp", token_id: t.tokenId } }); } catch (e) { if (e instanceof Forbidden) return denied(e.key); throw e; }
  if (!r) return err("unsupported");
  if (r.status === 404) return notFound();
  if (r.status !== 200) { // 위쪽 표시 오류는 코드와 콘솔과 같은 i18n 문구를 함께 낸다
    const code = (r.body as { error?: string }).error;
    if (op === "form-header" && code) return err(`${code}: ${tr((await mcpCtx(t)).locale, `form.header.error.${code}` as never)}`);
    return err(JSON.stringify(r.body));
  }
  return { ok: r.body as Record<string, unknown> };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export function registerForms(server: Srv) {
  const reg = (name: string, shape: z.ZodRawShape, cb: (a: any, ctx: unknown) => unknown) =>
    server.registerTool(name, { title: T(`mcp.${name}.title`), description: T(`mcp.${name}.description`), inputSchema: z.object(shape) } as never, cb as never);

  reg("list_forms", { site_id: z.string().uuid().optional() }, async (a: { site_id?: string }, ctx: unknown) => {
    const t = tokOf(ctx);
    const no = requireAnyKey(t, READ);
    if (no) return no;
    const ids = await accountSiteIds(await mcpCtx(t), READ.filter((k) => t.keys.has(k)));
    const sites = a.site_id ? ids.filter((i) => i === a.site_id) : ids;
    if (!sites.length) return json([]);
    return json(must(await db().from("forms").select("id,widget_id,title,status,submit_by,header_source,header_name,header_icon,created_at,archived_at").eq("workspace_id", t.workspaceId).in("widget_id", sites).order("created_at")));
  });

  reg("get_form", { form_id: z.string().uuid() }, async (a: { form_id: string }, ctx: unknown) => {
    const t = tokOf(ctx);
    const no = requireAnyKey(t, READ);
    if (no) return no;
    const f = await readable(t, a.form_id);
    if (!f) return notFound();
    const questions = must(await db().from("form_questions").select("key,kind,label,required,hidden,placeholder,help_text,options,max_length,display,max_choices,allow_other,position").eq("form_id", f.id).order("position"));
    return json({ ...f, questions });
  });

  reg("create_form", { site_id: z.string().uuid(), title: z.string().optional() }, async (a: { site_id: string; title?: string }, ctx: unknown) => {
    const out = await run(tokOf(ctx), "form.manage", "form-create", a);
    return "ok" in out ? json(out.ok) : out;
  });

  reg("update_form", {
    form_id: z.string().uuid(), title: z.string().optional(), questions: z.array(Q).optional(), add_questions: z.array(Q).optional(),
    settings: SETTINGS.optional(), header_source: z.enum(["workspace", "site", "form"]).optional(), header_name: z.string().max(200).nullable().optional(),
    header_icon: z.object({ content_type: z.string().max(40), data_base64: z.string().max(1_500_000) }).nullable().optional(), submit_by: z.enum(["anyone", "verified", "members", "private"]).optional(),
  }, async (a: { form_id: string; title?: string; questions?: z.infer<typeof Q>[]; add_questions?: z.infer<typeof Q>[]; settings?: z.infer<typeof SETTINGS>; header_source?: string; header_name?: string | null; header_icon?: { content_type: string; data_base64: string } | null; submit_by?: string }, ctx: unknown) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "form.manage");
    if (no) return no;
    const f = await readable(t, a.form_id);
    if (!f) return notFound(); // 읽기 범위 밖(다른 사이트, 다른 워크스페이스)은 없는 설문과 같다
    const body = { form_id: a.form_id };
    const steps: [string, Record<string, unknown>][] = [];
    if (a.title !== undefined || a.questions || a.add_questions) {
      const cur = a.questions ?? (must(await db().from("form_questions").select("key,kind,label,required,hidden,placeholder,help_text,options,max_length,display,max_choices,allow_other").eq("form_id", f.id).order("position")) as z.infer<typeof Q>[]);
      steps.push(["form-save", { ...body, title: a.title ?? f.title, questions: [...cur, ...(a.add_questions ?? [])] }]);
    }
    if (a.settings) steps.push(["form-settings", { ...body, ...(({ ...f, ...a.settings, notify_config: { ...(f.notify_config as object), ...a.settings.notify_config } })) }]);
    if (a.header_source !== undefined || a.header_name !== undefined || a.header_icon !== undefined) { // header_icon 은 null 이면 지우고, {content_type, data_base64} 면 올린다
      const h: Record<string, unknown> = { ...body };
      if (a.header_source !== undefined) h.header_source = a.header_source;
      if (a.header_name !== undefined) h.header_name = a.header_name;
      if (a.header_icon !== undefined) {
        const buf = a.header_icon ? Buffer.from(a.header_icon.data_base64, "base64") : null;
        h.header_icon = a.header_icon && buf ? { type: a.header_icon.content_type, size: buf.length, bytes: async () => buf } : null;
      }
      steps.push(["form-header", h]);
    }
    if (a.submit_by) steps.push(["form-access", { ...body, submit_by: a.submit_by }]);
    if (!steps.length) return err("nothing_to_update");
    let last: Record<string, unknown> = {};
    for (const [op, b] of steps) {
      const out = await run(t, "form.manage", op, b);
      if (!("ok" in out)) return out;
      last = { ...last, ...out.ok };
    }
    return json(last);
  });

  reg("set_form_status", { form_id: z.string().uuid(), status: z.enum(["open", "closed", "archived", "unarchive"]) }, async (a: { form_id: string; status: string }, ctx: unknown) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "form.manage");
    if (no) return no;
    const out = await run(t, "form.manage", "form-status", a);
    return "ok" in out ? json(out.ok) : out;
  });

  reg("delete_form", { form_id: z.string().uuid() }, async (a: { form_id: string }, ctx: unknown) => {
    const out = await run(tokOf(ctx), "form.delete", "form-delete", a);
    return "ok" in out ? json(out.ok) : out;
  });
}
