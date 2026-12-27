import "server-only";
import { readFormDefaults } from "./app-settings";
import { assertCanSite } from "./site-scope";
import type { ConsoleCtx } from "./console-auth";
import { db, must, rpc } from "./db";
import { t, type Locale } from "./i18n";

// 설문 변경 이벤트(form.created, form.updated, form.status_changed, form.deleted). 콘솔과 MCP 가 같은 곳에서 낸다. MCP 는 b._meta 로 via, token_id 를 싣는다.
export async function formEvent(ctx: ConsoleCtx, type: string, formId: string, payload: Record<string, unknown> = {}, meta: Record<string, unknown> = {}) {
  await rpc("emit_event", { p_ws: ctx.workspace.id, p_type: type, p_agg_type: "form", p_agg_id: formId, p_actor: { type: "operator", id: ctx.account.id }, p_payload: { form_id: formId, ...payload, visibility: "internal", ...meta } });
}

// 설문 편집 op(콘솔 route 가 넘긴다). 워크스페이스 범위(설문 조회에 workspace_id)와 사이트 범위(form.manage, form.delete)를 모두 확인한다.
export type FormOpResult = { status: number; body: unknown };
export const KINDS = ["name", "email", "phone", "short_text", "long_text", "single_choice", "multi_choice", "consent"] as const;
// 예약 키: 키 자체가 quiry 고객 연결이다(name 고객 이름, email 고객 이메일, phone 고객 휴대폰). 같은 이름 종류 질문만 쓸 수 있다
export const RESERVED = ["name", "email", "phone"] as const;
const linkChange = (a: string[], b: string[]) => {
  const linked = b.filter((k) => !a.includes(k)), unlinked = a.filter((k) => !b.includes(k));
  return linked.length || unlinked.length ? { links: { linked, unlinked } } : {};
};
const uuid = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/.test(v) ? v : null);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export async function formOp(ctx: ConsoleCtx, op: string, b: Record<string, unknown>): Promise<FormOpResult | null> {
  // 지운 뒤에는 이름과 사이트를 읽을 수 없어 웹훅이 쓰도록 미리 읽어 payload 에 싣는다
  const pre = op === "form-delete" && uuid(b.form_id) ? must(await db().from("forms").select("title,widget_id").eq("id", b.form_id as string).eq("workspace_id", ctx.workspace.id).maybeSingle()) as { title: string; widget_id: string } | null : null;
  const links = async () => op === "form-save" && uuid(b.form_id) ? (must(await db().from("form_questions").select("key").eq("form_id", b.form_id as string).in("key", [...RESERVED])) as { key: string }[]).map((x) => x.key) : [];
  const before = await links().catch(() => []); // 권한 검사는 formOpRun 이 하므로 여기서 실패해도 그쪽 오류가 나가게 둔다
  const r = await formOpRun(ctx, op, b);
  if (r && r.status === 200 && op !== "form-import") { // 가져오기의 이벤트는 cmd_form_import 가 같은 트랜잭션에서 낸다
    const meta = (b._meta ?? {}) as Record<string, unknown>;
    const id = String(b.form_id ?? (r.body as { form_id?: string }).form_id);
    const ev = op === "form-create" ? ["form.created", {}] : op === "form-delete" ? ["form.deleted", {}] : op === "form-archive" ? ["form.status_changed", { status: "archived" }]
      : op === "form-header" ? ["form.updated", { change: "header", changed: (r.body as { changed: string[] }).changed }]
      : op === "form-status" ? ["form.status_changed", { status: (r.body as { status: string }).status }] : ["form.updated", { change: op.slice(5), ...(op === "form-save" ? linkChange(before, await links()) : {}) }];
    // 공유 창 드롭다운이 공개 상태(status)도 바꿨으면 form.status_changed 를 함께 낸다
    const sc = op === "form-access" ? (r.body as { status_changed?: string }).status_changed : undefined;
    if (sc) await formEvent(ctx, "form.status_changed", id, { status: sc }, meta);
    await formEvent(ctx, ev[0] as string, id, { ...(ev[1] as Record<string, unknown>), ...(pre ? { form_name: pre.title, site_id: pre.widget_id } : {}) }, meta);
  }
  return r;
}

async function formOpRun(ctx: ConsoleCtx, op: string, b: Record<string, unknown>): Promise<FormOpResult | null> {
  if (op === "form-create") { // 새 설문: 질문 없는 비공개 설문. Free 한도는 DB 트리거(form_limit)가 거절한다
    const site = uuid(b.site_id);
    if (!site) return { status: 400, body: { error: "bad_request" } };
    const w = must(await db().from("widgets").select("id").eq("id", site).eq("workspace_id", ctx.workspace.id).maybeSingle());
    if (!w) return { status: 404, body: { error: "not_found" } };
    await assertCanSite(ctx, "form.manage", site);
    const r = await db().from("forms").insert({ workspace_id: ctx.workspace.id, widget_id: site, title: str(b.title, 100).trim() || t(ctx.locale, "form.new.title"), status: "closed", done_message: t(ctx.locale, "form.settings.defaultDone"), ...readFormDefaults(ctx.workspace.settings) }).select("id").single();
    if (r.error) { if (/form_limit/.test(r.error.message)) return { status: 403, body: { error: "form_limit" } }; throw new Error(r.error.message); }
    return { status: 200, body: { ok: true, form_id: r.data.id } };
  }
  if (op === "form-import") { // 계획(readQuestionPlan 결과)으로 비공개 설문과 질문을 한 트랜잭션에 만든다. imports 기록과 이벤트도 SQL 이 남기고 formImportUndo 로 되돌린다
    const site = uuid(b.site_id);
    if (!site || !Array.isArray(b.questions)) return { status: 400, body: { error: "bad_request" } };
    const w = must(await db().from("widgets").select("id").eq("id", site).eq("workspace_id", ctx.workspace.id).maybeSingle());
    if (!w) return { status: 404, body: { error: "not_found" } };
    await assertCanSite(ctx, "form.manage", site);
    try {
      const meta = (b._meta ?? {}) as Record<string, unknown>;
      const r = await rpc<{ form_id: string; count: number; import_id: string }>("cmd_form_import", {
        p_ws: ctx.workspace.id, p_site: site, p_title: str(b.title, 60), p_questions: b.questions,
        p_account: ctx.account.id, p_import: uuid(b.import_id), p_via: meta.token_id ? "mcp" : "console", p_file: str(b.file, 200) || null, p_meta: meta,
      });
      return { status: 200, body: { ok: true, ...r } };
    } catch (e) {
      const m = /(form_limit|duplicate_key|invalid_key|invalid_title|too_many_questions):?([^\s]*)/.exec((e as Error).message);
      if (m) return { status: m[1] === "form_limit" ? 403 : 400, body: { error: m[1], ...(m[2] ? { key: m[2] } : {}) } };
      if ((e as Error).message === "bad_import_id") return { status: 400, body: { error: "bad_request" } };
      if ((e as Error).message.startsWith("forbidden:")) return { status: 403, body: { error: "forbidden" } };
      throw e;
    }
  }
  if (op !== "form-save" && op !== "form-settings" && op !== "form-access" && op !== "form-archive" && op !== "form-delete" && op !== "form-status" && op !== "form-header") return null;
  const id = uuid(b.form_id);
  const f = id ? must(await db().from("forms").select("id,widget_id,status,submit_by").eq("id", id).eq("workspace_id", ctx.workspace.id).maybeSingle()) as { id: string; widget_id: string; status: string; submit_by: string } | null : null;
  if (!f) return { status: 404, body: { error: "not_found" } };
  await assertCanSite(ctx, op === "form-delete" ? "form.delete" : "form.manage", f.widget_id); // 지우기만 form.delete, 나머지 편집은 form.manage
  if (op === "form-status" || op === "form-archive") { // open, closed, archived, unarchive(보관에서 비공개로). 한도로 잠긴 설문은 손으로 못 바꾼다. form-archive 는 archived 와 같은 갱신이다
    if (op === "form-archive") b = { ...b, status: "archived" };
    const to = b.status === "unarchive" ? "closed" : b.status;
    if (to !== "open" && to !== "closed" && to !== "archived") return { status: 400, body: { error: "bad_request" } };
    if (f.status === "locked") return { status: 403, body: { error: "form_closed:locked" } };
    if (b.status === "unarchive" ? f.status !== "archived" : f.status === "archived") return { status: 403, body: { error: "form_closed:archived" } };
    // 공개로 열 때 submit_by 가 private 이면 anyone 으로 바꾼다(화면 값이 비공개로 남지 않게)
    const patch = to === "archived" ? { status: to, archived_at: new Date().toISOString(), archived_by: ctx.account.id } : { status: to, archived_at: null, archived_by: null, ...(to === "open" && f.submit_by === "private" ? { submit_by: "anyone" } : {}) };
    const r = await db().from("forms").update(patch).eq("id", f.id).eq("workspace_id", ctx.workspace.id);
    if (r.error) { if (/form_limit/.test(r.error.message)) return { status: 403, body: { error: "form_limit" } }; throw new Error(r.error.message); }
    return { status: 200, body: { ok: true, status: to } };
  }
  if (f.status === "locked" || f.status === "archived") return { status: 403, body: { error: `form_closed:${f.status}` } };
  if (op === "form-delete") { must(await db().from("forms").delete().eq("id", f.id).eq("workspace_id", ctx.workspace.id)); return { status: 200, body: { ok: true } }; } // 응답은 cascade, 대화는 form_id 만 비운다
  if (op === "form-access") {
    if (typeof b.submit_by !== "string" || !["anyone", "verified", "members", "private"].includes(b.submit_by)) return { status: 400, body: { error: "bad_request" } };
    // 공개 상태도 함께 바꾼다: private -> closed, 그 외 -> open. 무료 한도로 열 수 없으면 DB 트리거가 form_limit 로 거절한다
    const to = b.submit_by === "private" ? "closed" : "open";
    const r = await db().from("forms").update({ submit_by: b.submit_by, status: to }).eq("id", f.id).eq("workspace_id", ctx.workspace.id);
    if (r.error) { if (/form_limit/.test(r.error.message)) return { status: 403, body: { error: "form_limit" } }; throw new Error(r.error.message); }
    return { status: 200, body: { ok: true, ...(to !== f.status ? { status_changed: to } : {}) } };
  }
  if (op === "form-header") return formHeader(ctx, f.id, b);
  if (op === "form-settings") {
    const nc = (b.notify_config ?? {}) as Record<string, unknown>;
    const verify = b.verify_contact === true;
    const secs = b.popup_close_seconds;
    const patch = {
      done_message: str(b.done_message, 300).trim() || t(ctx.locale, "form.settings.defaultDone"),
      popup_close_seconds: typeof secs === "number" && Number.isInteger(secs) && secs >= 0 && secs <= 60 ? secs : null,
      verify_contact: verify, one_per_person: verify && b.one_per_person === true, allow_draft: verify && b.allow_draft === true, // 둘은 연락처 인증이 있어야 한다
      notify_mode: b.notify_mode === "custom" ? "custom" : "site",
      notify_config: { enabled: nc.enabled !== false, customer_email: nc.customer_email === true, customer_sms: nc.customer_sms === true },
    };
    must(await db().from("forms").update(patch).eq("id", f.id).eq("workspace_id", ctx.workspace.id));
    return { status: 200, body: { ok: true } };
  }
  if (!Array.isArray(b.questions)) return { status: 400, body: { error: "bad_request" } };
  const questions = [];
  for (const raw of b.questions) {
    const q = (raw ?? {}) as Record<string, unknown>;
    const kind = String(q.kind);
    if (!(KINDS as readonly string[]).includes(kind)) return { status: 400, body: { error: "bad_request" } };
    const choice = kind === "single_choice" || kind === "multi_choice";
    const options = choice && Array.isArray(q.options) ? q.options.map((o) => str(o, 200).trim()).filter(Boolean).slice(0, 50) : [];
    // 질문 설정 네 가지. 종류에 안 맞는 설정은 버리고, 맞는 설정의 잘못된 값은 거절한다(invalid_setting:<키>:<설정>)
    const bad = (name: string) => ({ status: 400, body: { error: "invalid_setting", key: str(q.key, 40), setting: name } });
    const intIn = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;
    const text = kind === "short_text" || kind === "long_text";
    if (text && q.max_length != null && !intIn(q.max_length, 1, kind === "short_text" ? 500 : 4000)) return bad("max_length");
    if (choice && q.display != null && q.display !== "buttons" && q.display !== "select") return bad("display");
    if (kind === "multi_choice" && q.max_choices != null && !intIn(q.max_choices, 1, 50)) return bad("max_choices");
    if (choice && q.allow_other != null && typeof q.allow_other !== "boolean") return bad("allow_other");
    // 예약 키(name, email, phone)는 같은 종류 질문만 쓴다. 그 밖 종류가 쓰면 invalid_setting:<키>:key
    if ((RESERVED as readonly string[]).includes(str(q.key, 40)) && str(q.key, 40) !== kind) return bad("key");
    // 약관과 동의: 필수로 만들 수 없다(서버 거절 consent_required). 설정은 항목과 마케팅 항목의 사이트, 채널, 야간만 받는다
    const cn = (q.consent ?? {}) as Record<string, unknown>;
    if (kind === "consent" && q.required === true) return { status: 400, body: { error: "consent_required", key: str(q.key, 40) } };
    if (kind === "consent" && !uuid(cn.item_id)) return bad("consent");
    const consent = kind === "consent" ? {
      item_id: cn.item_id, sites: Array.isArray(cn.sites) ? cn.sites.filter((x) => uuid(x)).slice(0, 100) : [],
      channels: Array.isArray(cn.channels) ? (["mail", "sms"] as const).filter((c) => (cn.channels as unknown[]).includes(c)) : ["mail"], night: cn.night === true,
    } : null;
    questions.push({
      consent, key: str(q.key, 40), kind, label: str(q.label, 200), required: q.required === true, hidden: q.hidden === true,
      placeholder: str(q.placeholder, 200), help_text: str(q.help_text, 300), options,
      max_length: text ? q.max_length ?? null : null, display: choice ? q.display ?? "buttons" : "buttons",
      max_choices: kind === "multi_choice" ? q.max_choices ?? null : null, allow_other: choice && q.allow_other === true,
    });
  }
  // 동의 질문의 항목은 폼의 사이트(forms.widget_id) 항목만 허용한다. 다른 사이트나 없는 항목은 consent_item_invalid
  const cids = [...new Set(questions.flatMap((q) => (q.consent ? [q.consent.item_id as string] : [])))];
  if (cids.length) {
    const ok = must(await db().from("consent_items").select("id").eq("workspace_id", ctx.workspace.id).eq("widget_id", f.widget_id).in("id", cids)) as { id: string }[];
    if (ok.length !== cids.length) return { status: 400, body: { error: "consent_item_invalid" } };
  }
  try {
    const r = await rpc<{ count: number }>("cmd_form_save", { p_ws: ctx.workspace.id, p_form: f.id, p_title: str(b.title, 60), p_questions: questions, p_description: str(b.description, 300) });
    return { status: 200, body: { ok: true, ...r } };
  } catch (e) {
    const m = /(duplicate_key|invalid_key|invalid_title|too_many_questions|consent_required|consent_item_invalid):?([^\s]*)/.exec((e as Error).message);
    if (m) return { status: 400, body: { error: m[1], key: m[2] } };
    throw e;
  }
}

// 설문 가져오기 미리 보기 이벤트(콘솔과 MCP). 상태를 바꾸지 않아 이벤트만 쓴다. 아직 설문이 없어 form_id 는 없다
export async function emitFormPreviewed(ws: string, account: string, via: "console" | "mcp", questions: number) {
  await rpc("emit_event", { p_ws: ws, p_type: "import.previewed", p_agg_type: "workspace", p_agg_id: ws, p_actor: { type: "operator", id: account }, p_payload: { kind: "form", via, questions, visibility: "internal" } });
}

// 가져온 설문 되돌리기. 판정(24시간, 응답, 공개, 수정, 권한)은 cmd_import_undo 가 한다. 거절하면 이유를 message 로 준다
const UNDO_ERRORS: Record<string, [string, string]> = {
  import_undo_expired: ["undo_expired", "import.err.undoExpired"], import_already_undone: ["undo_done", "import.err.undoDone"],
  import_form_has_responses: ["form_has_responses", "import.err.formHasResponses"], import_form_published: ["form_published", "import.err.formPublished"],
  import_form_edited: ["form_edited", "import.err.formEdited"], form_not_found: ["form_gone", "import.err.formGone"],
};
export function formUndoRefusal(e: unknown, L: Locale): { error: string; message: string } | null {
  const x = UNDO_ERRORS[(e as Error).message];
  return x ? { error: x[0], message: t(L, x[1]) } : null;
}
export async function formImportUndo(ctx: ConsoleCtx, importId: unknown): Promise<FormOpResult> {
  const id = uuid(importId);
  if (!id) return { status: 400, body: { error: "bad_request" } };
  const imp = must(await db().from("imports").select("form_id").eq("id", id).eq("workspace_id", ctx.workspace.id).eq("kind", "form").maybeSingle()) as { form_id: string | null } | null;
  if (!imp) return { status: 404, body: { error: "not_found" } };
  const f = imp.form_id ? must(await db().from("forms").select("widget_id").eq("id", imp.form_id).eq("workspace_id", ctx.workspace.id).maybeSingle()) as { widget_id: string } | null : null;
  if (f) await assertCanSite(ctx, "form.manage", f.widget_id);
  else if (!ctx.can("form.manage")) return { status: 403, body: { error: "forbidden" } };
  try {
    const r = await rpc<{ removed_forms: number; questions: number }>("cmd_import_undo", { p_account: ctx.account.id, p_import: id });
    return { status: 200, body: { ok: true, ...r } };
  } catch (e) {
    const no = formUndoRefusal(e, ctx.locale);
    if (no) return { status: 409, body: no };
    if ((e as Error).message.startsWith("forbidden:")) return { status: 403, body: { error: "forbidden" } };
    throw e;
  }
}

// 위쪽 표시 저장. 콘솔 설정과 MCP update_form 이 부른다. 안 넘긴 칸은 그대로 두고, header_icon 은 null 이면 지우고 파일({type,size,bytes})이면 branding 버킷에 올린다.
// 오류는 코드(header_source_invalid, header_name_required, header_name_too_long, header_icon_type, header_icon_size, header_icon_square, header_icon_upload)로 낸다. 문구는 i18n form.header.error.<코드>.
const ICON_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/svg+xml": "svg" };
// ponytail: 정사각형 검사는 PNG(IHDR), JPG(SOF), SVG(viewBox, width/height)만 읽는다. 읽지 못하면 통과시킨다.
function iconSize(type: string, buf: Buffer): [number, number] | null {
  if (type === "image/png") return buf.length > 24 && buf.toString("latin1", 12, 16) === "IHDR" ? [buf.readUInt32BE(16), buf.readUInt32BE(20)] : null;
  if (type === "image/jpeg") {
    for (let i = 2; i + 9 < buf.length;) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
      i += m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7) ? 2 : 2 + buf.readUInt16BE(i + 2);
    }
    return null;
  }
  const tag = /<svg\b[^>]*>/i.exec(buf.toString("utf8", 0, 4096))?.[0] ?? "";
  const vb = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(tag);
  if (vb) return [+vb[1], +vb[2]];
  const w = /\swidth\s*=\s*["']([\d.]+)/i.exec(tag), h = /\sheight\s*=\s*["']([\d.]+)/i.exec(tag);
  return w && h ? [+w[1], +h[1]] : null;
}
type IconFile = { type: string; size: number; bytes: () => Promise<Buffer> };
async function formHeader(ctx: ConsoleCtx, formId: string, b: Record<string, unknown>): Promise<FormOpResult> {
  const bad = (error: string) => ({ status: 400, body: { error } });
  const cur = must(await db().from("forms").select("header_source,header_name,header_icon").eq("id", formId).eq("workspace_id", ctx.workspace.id).single()) as { header_source: string; header_name: string | null; header_icon: string | null };
  const source = b.header_source === undefined ? cur.header_source : b.header_source;
  if (source !== "workspace" && source !== "site" && source !== "form") return bad("header_source_invalid");
  let name = cur.header_name;
  if (b.header_name !== undefined) {
    if (b.header_name !== null && typeof b.header_name !== "string") return bad("header_name_invalid");
    name = (b.header_name as string | null)?.trim() || null;
    if (name && [...name].length > 40) return bad("header_name_too_long");
  }
  if (source === "form" && !name) return bad("header_name_required");
  let icon = cur.header_icon;
  if (b.header_icon === null) icon = null;
  else if (b.header_icon !== undefined) {
    const file = b.header_icon as IconFile;
    const ext = ICON_TYPES[file.type];
    if (!ext) return bad("header_icon_type");
    if (!(file.size <= 1024 * 1024)) return bad("header_icon_size");
    const bytes = await file.bytes();
    const dim = iconSize(file.type, bytes);
    if (dim && dim[0] !== dim[1]) return bad("header_icon_square");
    const path = `${ctx.workspace.id}/form-${formId}-${Date.now()}.${ext}`;
    const up = await db().storage.from("branding").upload(path, bytes, { contentType: file.type, upsert: false });
    if (up.error) return bad("header_icon_upload");
    icon = db().storage.from("branding").getPublicUrl(path).data.publicUrl;
  }
  const changed = (["header_source", "header_name", "header_icon"] as const).filter((k) => ({ header_source: source, header_name: name, header_icon: icon })[k] !== cur[k]);
  must(await db().from("forms").update({ header_source: source, header_name: name, header_icon: icon }).eq("id", formId).eq("workspace_id", ctx.workspace.id));
  return { status: 200, body: { ok: true, changed, header_source: source, header_name: name, header_icon: icon } };
}
