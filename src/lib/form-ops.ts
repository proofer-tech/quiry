import "server-only";
import { assertCanSite } from "./site-scope";
import type { ConsoleCtx } from "./console-auth";
import { db, must, rpc } from "./db";

// 설문 편집 op(콘솔 route 가 넘긴다). 워크스페이스 범위(설문 조회에 workspace_id)와 사이트 범위(site.manage)를 모두 확인한다.
export type FormOpResult = { status: number; body: unknown };
export const KINDS = ["name", "email", "phone", "short_text", "long_text", "single_choice", "multi_choice"] as const;
const uuid = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/.test(v) ? v : null);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export async function formOp(ctx: ConsoleCtx, op: string, b: Record<string, unknown>): Promise<FormOpResult | null> {
  if (op !== "form-save") return null;
  const id = uuid(b.form_id);
  const f = id ? must(await db().from("forms").select("id,widget_id,status").eq("id", id).eq("workspace_id", ctx.workspace.id).maybeSingle()) as { id: string; widget_id: string; status: string } | null : null;
  if (!f) return { status: 404, body: { error: "not_found" } };
  await assertCanSite(ctx, "site.manage", f.widget_id);
  if (f.status === "locked" || f.status === "archived") return { status: 403, body: { error: `form_closed:${f.status}` } };
  if (!Array.isArray(b.questions)) return { status: 400, body: { error: "bad_request" } };
  const questions = [];
  for (const raw of b.questions) {
    const q = (raw ?? {}) as Record<string, unknown>;
    const kind = String(q.kind);
    if (!(KINDS as readonly string[]).includes(kind)) return { status: 400, body: { error: "bad_request" } };
    const choice = kind === "single_choice" || kind === "multi_choice";
    const options = choice && Array.isArray(q.options) ? q.options.map((o) => str(o, 200).trim()).filter(Boolean).slice(0, 50) : [];
    questions.push({
      key: str(q.key, 40), kind, label: str(q.label, 200), required: q.required === true, hidden: q.hidden === true,
      reply_contact: q.reply_contact === true && (kind === "email" || kind === "phone"),
      placeholder: str(q.placeholder, 200), help_text: str(q.help_text, 300), options,
    });
  }
  try {
    const r = await rpc<{ count: number }>("cmd_form_save", { p_ws: ctx.workspace.id, p_form: f.id, p_title: str(b.title, 100), p_questions: questions });
    return { status: 200, body: { ok: true, ...r } };
  } catch (e) {
    const m = /(duplicate_key|invalid_key|invalid_title|too_many_questions):?([^\s]*)/.exec((e as Error).message);
    if (m) return { status: 400, body: { error: m[1], key: m[2] } };
    throw e;
  }
}
