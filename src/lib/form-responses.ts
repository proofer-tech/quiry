import "server-only";
import { db, must, rpc } from "./db";
import { Forbidden, assertCanSite, type ConsoleCtx } from "./console-auth";
import { contactScope, identitiesOf, isLocked, labelOf } from "./console-data";
import { csvCell } from "./import-csv";
import { maskIdentity } from "./identity";
import { REPLY_LABELS, replyOf, STATES, kstDay, matches, parseFilter, show, type FFilter } from "./forms-filter";

export type RespRow = { id: string; answers: Record<string, unknown> | null; submitted_at: string; conversation_id: string | null; contact_id: string | null; contact_verified: boolean };
export type Q = { key: string; kind: string };

// 연락처 질문(email, phone) 답은 contact.pii.read 가 없으면 가린다(고객 식별자와 같은 규칙)
export function maskAnswers(answers: Record<string, unknown> | null, qs: Q[], pii: boolean): Record<string, unknown> {
  const out = { ...(answers ?? {}) };
  if (pii) return out;
  for (const q of qs) if ((q.kind === "email" || q.kind === "phone") && typeof out[q.key] === "string" && out[q.key]) out[q.key] = maskIdentity(q.kind, out[q.key] as string);
  return out;
}

// 탭 숫자(질문, 설정, 응답 탭): 행을 읽지 않고 제출된 응답만 센다. 응답 표의 all.length 와 같은 뜻
export async function responseCount(formId: string): Promise<number> {
  const { count, error } = await db().from("form_responses").select("id", { count: "exact", head: true }).eq("form_id", formId).eq("draft", false);
  if (error) throw error;
  return count ?? 0;
}

const stateCode = (c: { status: string; last_message_sender: string | null } | undefined) => (!c ? "" : c.status);

// 응답 표(page.tsx)와 CSV 라우트와 같은 판정: 같은 parseFilter, matches, q 검색. 가린 답으로 거르므로 가려진 값으로는 찾아지지 않는다.
// ponytail: 전체를 500건씩 읽어 메모리에서 거른다(응답 표와 같다). 수만 건이면 DB 쪽 거르기로 바꾼다
export async function filteredResponses(ctx: ConsoleCtx, formId: string, flt: FFilter, q: string, pii: boolean) {
  const wsId = ctx.workspace.id;
  const qs = must(await db().from("form_questions").select("key,kind").eq("form_id", formId).order("position")) as Q[];
  const all: RespRow[] = [];
  for (let from = 0; ; from += 500) {
    const part = must(await db().from("form_responses").select("id,answers,submitted_at,conversation_id,contact_id,contact_verified").eq("form_id", formId).eq("draft", false).order("submitted_at", { ascending: false }).order("id").range(from, from + 499)) as RespRow[];
    all.push(...part);
    if (part.length < 500) break;
  }
  const cids = [...new Set(all.flatMap((r) => (r.conversation_id ? [r.conversation_id] : [])))];
  const conv = new Map<string, { status: string; last_message_sender: string | null }>();
  for (let i = 0; i < cids.length; i += 200) for (const c of must(await db().from("conversations").select("id,status,last_message_sender").eq("workspace_id", wsId).in("id", cids.slice(i, i + 200))) as { id: string; status: string; last_message_sender: string | null }[]) conv.set(c.id, c);
  const rows = shape(all.map((r) => ({ ...r, state: stateCode(r.conversation_id ? conv.get(r.conversation_id) : undefined), reply: replyOf(r.conversation_id ? conv.get(r.conversation_id) : undefined) })), qs, flt, q, pii);
  return { qs, total_all: all.length, rows };
}

// 순수 함수(시험 대상): 답을 가리고 응답 표와 같은 조건으로 거른다
export function shape<T extends RespRow & { state: string; reply: string }>(all: T[], qs: Q[], flt: FFilter, q: string, pii: boolean) {
  const needle = q.trim().toLowerCase();
  return all.map((r) => ({ ...r, answers: maskAnswers(r.answers, qs, pii) }))
    .filter((r) => matches({ answers: r.answers, submitted_at: r.submitted_at, state: r.state, reply: r.reply, linked: !!r.contact_id && r.contact_verified }, flt)
      && (!needle || Object.values(r.answers).some((v) => show(v).toLowerCase().includes(needle))));
}

export function filterFromArgs(a: { statuses?: string[]; reply?: "need" | "done"; customer?: "linked" | "unverified"; from?: string; to?: string; answers?: Record<string, string[]>; text?: Record<string, string> }) {
  const sp = new URLSearchParams();
  if (a.statuses?.length) sp.set("st", a.statuses.join(","));
  if (a.reply) sp.set("rp", a.reply);
  if (a.customer) sp.set("cu", a.customer);
  if (a.from) sp.set("from", a.from);
  if (a.to) sp.set("to", a.to);
  for (const [k, v] of Object.entries(a.answers ?? {})) for (const x of v) sp.append(`k.${k}`, x);
  for (const [k, v] of Object.entries(a.text ?? {})) sp.set(`t.${k}`, v); // "<op>:<글>" (inc, eq, ninc, empty, nempty)
  return parseFilter({ all: (k) => sp.getAll(k), keys: () => [...sp.keys()] });
}

// 고객 이름: 확인된 응답만, 잠긴 고객과 고객 범위 밖은 숨긴다(응답 표와 같다)
export async function customerNames(ctx: ConsoleCtx, rows: RespRow[]) {
  const pids = [...new Set(rows.flatMap((r) => (r.contact_id && r.contact_verified ? [r.contact_id] : [])))];
  const names = new Map<string, string>();
  if (!pids.length) return names;
  const cs = await contactScope(ctx);
  for (let i = 0; i < pids.length; i += 200) {
    const cr = must(await db().from("contacts").select("id,name,locked_at").eq("workspace_id", ctx.workspace.id).in("id", pids.slice(i, i + 200))) as { id: string; name: string | null; locked_at: string | null }[];
    const ids = await identitiesOf(ctx, cr.map((x) => x.id));
    for (const x of cr) if (!x.locked_at && (!cs || cs.has(x.id))) names.set(x.id, labelOf(x.name, ids.get(x.id), ctx.locale));
  }
  return names;
}

const submitted = (iso: string) => `${kstDay(iso)} ${new Date(new Date(iso).getTime() + 9 * 3_600_000).toISOString().slice(11, 19)}`;
// 응답 CSV 와 같은 열: 질문 키 순서, 제출 시각, 대화 상태, quiry 고객
export function csvOf(qs: Q[], rows: (RespRow & { state: string; reply: string })[], names: Map<string, string>) {
  const line = (cells: unknown[]) => cells.map(csvCell).join(",") + "\r\n";
  return "﻿" + line([...qs.map((k) => k.key), "제출 시각", "대화 상태", "답장", "quiry 고객"])
    + rows.map((r) => line([...qs.map((k) => show(r.answers?.[k.key])), submitted(r.submitted_at), STATES.find(([s]) => s === r.state)?.[1] ?? "", REPLY_LABELS.find(([s]) => s === r.reply)?.[1] ?? "", (r.contact_id && r.contact_verified && names.get(r.contact_id)) || ""])).join("");
}

// 가져온 응답에서 대화 열기(콘솔 op form-response-open). 응답을 볼 수 있고 그 사이트에서 답장할 수 있으며 고객이 범위 안이고 잠기지 않았을 때만 연다.
// 결과 { status, body }: 없거나 범위 밖은 404, 고객이 없는 응답은 409
export async function openResponseConversation(ctx: ConsoleCtx, responseId: string): Promise<{ status: number; body: unknown }> {
  const r = must(await db().from("form_responses").select("id,widget_id,contact_id,import_id").eq("id", responseId).eq("workspace_id", ctx.workspace.id).maybeSingle()) as { id: string; widget_id: string | null; contact_id: string | null; import_id: string | null } | null;
  if (!r || !r.import_id) return { status: 404, body: { error: "not_found" } };
  await assertCanSite(ctx, "form.response.read", r.widget_id);
  await assertCanSite(ctx, "conversation.reply", r.widget_id);
  if (!r.contact_id) return { status: 409, body: { error: "no_contact" } };
  const cs = await contactScope(ctx);
  if (cs && !cs.has(r.contact_id)) return { status: 404, body: { error: "not_found" } };
  if (await isLocked(r.contact_id)) throw new Forbidden("locked");
  const out = await rpc<{ conversation_id: string; already?: boolean }>("cmd_form_response_open", { p_account: ctx.account.id, p_response: r.id });
  return { status: 200, body: { ok: true, ...out } };
}

// 응답 하나를 열어 봤다는 이벤트(콘솔 패널과 MCP get_form_response 가 같은 곳에서 낸다). 읽을 수 있는 응답일 때만 낸다.
// 결과: 응답 행(없거나 다른 워크스페이스면 null). 사이트 권한은 부르는 쪽이 이미 확인한 뒤에 부른다.
export async function emitResponseOpened(wsId: string, accountId: string, formId: string, responseId: string, meta: Record<string, unknown> = {}) {
  await rpc("emit_event", { p_ws: wsId, p_type: "form.response.opened", p_agg_type: "form_response", p_agg_id: responseId, p_actor: { type: "operator", id: accountId }, p_payload: { form_id: formId, response_id: responseId, visibility: "internal", ...meta } });
}

// 콘솔 op form-response-opened: 응답을 읽을 수 있을 때만 이벤트를 남긴다. 없거나 범위 밖이면 404
export async function responseOpenedOp(ctx: ConsoleCtx, responseId: string): Promise<{ status: number; body: unknown }> {
  const r = must(await db().from("form_responses").select("id,form_id,widget_id").eq("id", responseId).eq("workspace_id", ctx.workspace.id).eq("draft", false).maybeSingle()) as { id: string; form_id: string; widget_id: string | null } | null;
  if (!r) return { status: 404, body: { error: "not_found" } };
  await assertCanSite(ctx, "form.response.read", r.widget_id);
  await emitResponseOpened(ctx.workspace.id, ctx.account.id, r.form_id, r.id);
  return { status: 200, body: { ok: true } };
}
