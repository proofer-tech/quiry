import { t as tr } from "./i18n";
import { autoReplyIfClaimable, formResponseLimitReached } from "./claimable-limits";
import { consentEvidence } from "@/lib/consent-evidence";
import "server-only";
import { createHash } from "node:crypto";
import { db, must, rpc } from "./db";
import { normIdentity } from "./identity";
import { HttpError, type Visitor } from "./widget";
import { after } from "next/server";
import { attributeClicks } from "./link-attrib";
import { consentItemByKey } from "./collect";

// 설문 제출 경로. 응답 1행, 받은 문의 대화 1개(시작점 = 설문 id), 새 문의 이벤트는 cmd_form_submit 한 트랜잭션이 만든다.
// 알림은 conversation.opened 하나뿐이고 설문별 설정은 notify/operator.ts 가 form_id 로 판정한다.

export type FormRow = {
  id: string; workspace_id: string; widget_id: string; title: string; status: string; submit_by: string;
  notify_mode: string; notify_config: { enabled?: boolean };
  verify_contact: boolean; one_per_person: boolean; allow_draft: boolean;
  done_message: string; popup_close_seconds: number | null;
};
export type QuestionRow = { key: string; kind: string; label: string; required: boolean; hidden: boolean; options: unknown; max_length?: number | null; max_choices?: number | null; allow_other?: boolean; consent?: ConsentCfg | null };
export const QUESTION_COLS = "key,kind,label,required,hidden,options,max_length,max_choices,allow_other,consent";
// 약관과 동의 질문 설정(form_questions.consent). 답은 ["ok"] 또는 ["ok","night"]. 동의 질문은 늘 선택이다
export type ConsentCfg = { item_id: string; sites?: string[]; channels?: ("mail" | "sms")[]; night?: boolean };
// 글자 수 상한: 짧은 글 100, 긴 글 2000(설정이 없으면). 이름, 이메일, 전화는 500 고정
export const maxLen = (q: Pick<QuestionRow, "kind" | "max_length">) => q.kind === "short_text" ? q.max_length ?? 100 : q.kind === "long_text" ? q.max_length ?? 2000 : 500;
const OTHER_MAX = 200; // 기타 답과 보기 한 개의 길이 상한

// 제한: 같은 기기 또는 같은 IP 가 10분에 5번(함정 칸이 채워진 시도는 저장하지 않아 세지 않는다)
export const RATE = { windowMs: 10 * 60_000, max: 5 };
// 함정 칸 이름. 위젯과 폼 페이지가 사람 눈에 안 보이게 그리고, 사람은 못 채운다
export const TRAP_FIELD = "website";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

// 보이는 질문은 필수와 종류별 형식을 검사하고, 숨긴 질문은 Quiry.form.open values 로 받은 값을 그대로(길이만 자르고) 저장한다.
// 설문에 없는 키는 버린다. 틀리면 HttpError(400, "invalid_answer:<키>")
export function validateAnswers(questions: QuestionRow[], values: unknown): Record<string, string | string[]> {
  const src = values && typeof values === "object" && !Array.isArray(values) ? (values as Record<string, unknown>) : {};
  const out: Record<string, string | string[]> = {};
  for (const q of questions) {
    const raw = src[q.key];
    if (q.kind === "consent") { // 숨기거나 안 고르면 기록 없음. 필수 검사 없음. 야간 체크는 설정이 켜진 질문만, 광고 동의(ok) 없이는 못 받는다
      const a = Array.isArray(raw) ? raw : raw === "ok" || raw === true ? ["ok"] : [];
      if (!q.hidden && a.includes("ok")) out[q.key] = q.consent?.night && a.includes("night") ? ["ok", "night"] : ["ok"];
      continue;
    }
    if (q.hidden) { const s = text(raw, 1000); if (s) out[q.key] = s; continue; }
    const bad = () => new HttpError(400, `invalid_answer:${q.key}`);
    if (q.kind === "multi_choice") {
      const opts = Array.isArray(q.options) ? q.options.map(String) : [];
      const arr = Array.isArray(raw) ? raw.map((x) => text(x, OTHER_MAX + 1)).filter(Boolean) : [];
      if (arr.some((x) => x.length > OTHER_MAX || (!q.allow_other && !opts.includes(x)))) throw bad(); // 보기에 없는 값은 기타를 허용할 때만
      if (!arr.length) { if (q.required) throw bad(); continue; }
      const uniq = [...new Set(arr)];
      if (q.max_choices && uniq.length > q.max_choices) throw bad();
      out[q.key] = uniq;
      continue;
    }
    const lim = q.kind === "single_choice" ? OTHER_MAX : maxLen(q);
    const s = text(raw, lim + 1);
    if (s.length > lim) throw bad(); // 자르지 않고 거절한다
    if (!s) { if (q.required) throw bad(); continue; }
    if (q.kind === "email" && !EMAIL.test(s)) throw bad();
    if (q.kind === "phone" && !normIdentity("phone", s)) throw bad();
    if (q.kind === "single_choice" && !q.allow_other && !(Array.isArray(q.options) ? q.options.map(String) : []).includes(s)) throw bad();
    out[q.key] = s;
  }
  return out;
}

// 받은 문의 첫 메시지 본문: 질문 순서대로 "라벨: 값"
export function composeBody(questions: QuestionRow[], answers: Record<string, string | string[]>, title: string) {
  const lines = questions.filter((q) => !q.hidden && q.kind !== "consent" && answers[q.key] !== undefined)
    .map((q) => `${q.label || q.key}: ${Array.isArray(answers[q.key]) ? (answers[q.key] as string[]).join(", ") : answers[q.key]}`);
  return lines.join("\n").slice(0, 8000) || title;
}

// 동의 질문의 답을 cmd_consent 로 기록한다(쓰기는 cmd_consent 한 곳). 마케팅 항목(marketing_email)이면 채널에 문자가 있을 때 marketing_sms 도, 야간 체크가 있으면 night_ad 도 함께 기록한다.
// 항목에 배포한 문구가 없으면 기록하지 않는다. 기록 실패는 제출을 막지 않는다(응답은 이미 저장됨)
export async function recordConsents(wsId: string, contactId: string, questions: QuestionRow[], answers: Record<string, string | string[]>, ctx: { form_id: string; response_id: string; site_id?: string }) {
  for (const q of questions) {
    const a = answers[q.key];
    if (q.kind !== "consent" || !q.consent || !Array.isArray(a) || !a.includes("ok")) continue;
    let mq = db().from("consent_items").select("id,template_key").eq("workspace_id", wsId).eq("id", q.consent.item_id);
    if (ctx.site_id) mq = mq.eq("widget_id", ctx.site_id); // 폼의 사이트 항목만
    const main = must(await mq.maybeSingle()) as { id: string; template_key: string | null } | null;
    if (!main) continue;
    const ids = [main.id];
    if (main.template_key === "marketing_email") {
      if (q.consent.channels?.includes("sms")) { const sms = await consentItemByKey(wsId, "marketing_sms", ctx.site_id); if (sms) ids.push(sms.id); }
      if (a.includes("night")) { const n = await consentItemByKey(wsId, "night_ad", ctx.site_id); if (n) ids.push(n.id); }
    }
    const ev = await consentEvidence();
    for (const item_id of ids) {
      const txt = must(await db().from("consent_texts").select("id").eq("item_id", item_id).not("published_at", "is", null).order("effective_on", { ascending: false }).order("seq", { ascending: false }).limit(1)) as { id: string }[];
      if (!txt[0]) continue;
      await rpc("cmd_consent", { p_ws: wsId, p_actor: null, p_action: "grant", p_args: { contact_id: contactId, item_id, text_id: txt[0].id, source: "form", meta: { form_id: ctx.form_id, response_id: ctx.response_id, sites: q.consent.sites ?? [], channels: q.consent.channels ?? [], ...ev } } })
        .catch(() => null);
    }
  }
}

// 공개 여부 판정 하나: 화면(머리 칩, 응답 화면, 목록, 단독 주소 OwnerBar)이 모두 이 함수를 쓴다. 공유 창 드롭다운 값(formAccess)이 비공개가 아닐 때만 공개 중이다.
export const isFormOpen = (f: Pick<FormRow, "status" | "submit_by">) => f.status === "open" && f.submit_by !== "private";
// 드롭다운이 보여 주는 값: status 가 open 이 아니면(closed 등) 비공개, 아니면 submit_by
export const formAccess = (f: Pick<FormRow, "status" | "submit_by">) => (f.status === "open" ? f.submit_by : "private");

// 닫힘 사유. 열려 있고 제출할 수 있으면 null
export function closedReason(f: Pick<FormRow, "status" | "submit_by">, verified: boolean): string | null {
  if (f.status !== "open") return f.status;
  if (f.submit_by === "private") return "private";
  // ponytail: 'members'(워크스페이스 멤버만)는 방문자 세션으로 멤버를 알 수 없어 인증한 사용자로 제한한다. 멤버 세션 연동이 생기면 분리
  if ((f.submit_by === "verified" || f.submit_by === "members") && !verified) return f.submit_by;
  return null;
}

// 확인된 고객: 회원 ID 로 이어졌거나(boot 의 서명 identify), 제출한 이메일과 전화가 이미 인증한 연락처와 같을 때.
// 확인 안 된 이메일은 같은 값의 기존 고객과 합치지 않는다(대화는 이 기기의 고객에 붙고 응답의 고객 연결만 비운다)
async function isVerified(v: Visitor, answers: Record<string, string | string[]>, questions: QuestionRow[]) {
  const c = must(await db().from("contacts").select("external_id").eq("id", v.contactId).maybeSingle()) as { external_id: string | null } | null;
  if (c?.external_id) return true;
  const given = questions.filter((q) => (q.kind === "email" || q.kind === "phone") && typeof answers[q.key] === "string")
    .map((q) => normIdentity(q.kind as "email" | "phone", answers[q.key] as string)).filter((x): x is NonNullable<typeof x> => !!x);
  if (!given.length) return false;
  const ids = must(await db().from("contact_identities").select("kind,value").eq("contact_id", v.contactId).not("verified_at", "is", null)) as { kind: string; value: string }[];
  return given.some((g) => ids.some((i) => i.kind === g.kind && i.value === g.value));
}

const ipHash = (req: Request) => {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "";
  return ip ? createHash("sha256").update(`form-ip:${ip}`).digest("hex").slice(0, 32) : null;
};

const FORM_COLS = "done_message,popup_close_seconds,id,workspace_id,widget_id,title,status,submit_by,notify_mode,notify_config,verify_contact,one_per_person,allow_draft";

// 연락처 인증: 기존 verify-start/verify(6자리 코드, 10분, 5회)로 인증한 이메일이나 전화가 이 고객에 있으면 확인된 것이다.
// 인증하면 고객이 합쳐지므로 인증 연락처 하나 = contact_id 하나이고, 한 사람당 하나와 임시저장이 이 키를 쓴다.
async function hasVerifiedContact(v: Visitor) {
  const r = must(await db().from("contact_identities").select("kind").eq("contact_id", v.contactId).not("verified_at", "is", null).limit(1)) as unknown[];
  return r.length > 0;
}
const needsContact = (f: Pick<FormRow, "verify_contact" | "one_per_person">) => f.verify_contact || f.one_per_person; // 한 사람은 인증 연락처로만 가를 수 있다

// 닫힘 신호(공개 설문 조회가 질문 대신 돌려준다): { closed: true, name }. 비공개와 보관함은 설문 이름을, 지운 설문은 null 을 담는다. 세 경우는 이유를 밝히지 않는다.
// 거절 응답(제출, 임시저장): HttpError 403 "form_closed:<사유>" (사유는 locked, archived, private, verified, members, deleted)
export type ClosedSignal = { closed: true; name: string | null };
export const closedSignal = (name: string | null): ClosedSignal => ({ closed: true, name });

// 지운 설문인가(deleted_forms 에 id 가 있다). workspace 를 주면 그 워크스페이스의 설문만 센다
// 테이블이 아직 없는 DB(PGRST205)에서는 지운 설문이 없는 것으로 본다
const noTable = (e: unknown) => (e as { code?: string })?.code === "PGRST205";
export async function isDeletedForm(id: string, workspaceId?: string) {
  let q = db().from("deleted_forms").select("id").eq("id", id);
  if (workspaceId) q = q.eq("workspace_id", workspaceId);
  const r = await q.maybeSingle();
  if (r.error && noTable(r.error)) return false;
  return !!must(r);
}

// 지운 설문이 속했던 워크스페이스 id. 지운 설문이 아니면 null
export async function deletedFormWorkspace(id: string) {
  const r = await db().from("deleted_forms").select("workspace_id").eq("id", id).maybeSingle();
  if (r.error && noTable(r.error)) return null;
  return (must(r) as { workspace_id: string } | null)?.workspace_id ?? null;
}

async function loadForm(v: Visitor, b: Record<string, unknown>) {
  const id = typeof b.form_id === "string" ? b.form_id : "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "form_not_found");
  const f = must(await db().from("forms").select(FORM_COLS).eq("id", id).eq("workspace_id", v.workspace.id).maybeSingle()) as FormRow | null;
  if (f) return f;
  if (await isDeletedForm(id, v.workspace.id)) throw new HttpError(403, "form_closed:deleted");
  throw new HttpError(404, "form_not_found");
}

// 방문자 상태: 인증한 이메일과(있으면) 이 설문에 이미 낸 응답. 인증 전이면 둘 다 비어 있다
export async function getFormState(v: Visitor, b: Record<string, unknown>) {
  const f = await loadForm(v, b);
  const ids = must(await db().from("contact_identities").select("value").eq("contact_id", v.contactId).eq("kind", "email").not("verified_at", "is", null).limit(1)) as { value: string }[];
  const verified = await hasVerifiedContact(v);
  const r = verified && f.one_per_person
    ? (must(await db().from("form_responses").select("answers,submitted_at").eq("form_id", f.id).eq("contact_id", v.contactId).eq("draft", false).order("submitted_at", { ascending: false }).limit(1).maybeSingle()) as { answers: unknown; submitted_at: string } | null)
    : null;
  return { ok: true, verified, email: ids[0]?.value ?? null, responded: r ? { at: r.submitted_at, answers: r.answers } : null };
}

// 임시저장 열기: 인증한 연락처의 작성 중 답. 없으면 values 가 null
export async function getDraft(v: Visitor, b: Record<string, unknown>) {
  const f = await loadForm(v, b);
  if (!f.allow_draft) throw new HttpError(403, "draft_off");
  if (!(await hasVerifiedContact(v))) throw new HttpError(403, "verify_required");
  const r = must(await db().from("form_responses").select("answers").eq("form_id", f.id).eq("contact_id", v.contactId).eq("draft", true).maybeSingle()) as { answers: unknown } | null;
  return { ok: true, values: r?.answers ?? null };
}

// 임시저장: 필수와 형식은 제출 때 검사하므로 여기서는 설문에 있는 키만 길이를 잘라 저장한다
export async function saveDraft(v: Visitor, b: Record<string, unknown>) {
  const f = await loadForm(v, b);
  if (!f.allow_draft) throw new HttpError(403, "draft_off");
  const early = closedReason(f, true);
  if (early) throw new HttpError(403, `form_closed:${early}`);
  if (!(await hasVerifiedContact(v))) throw new HttpError(403, "verify_required");
  const qs = must(await db().from("form_questions").select("key,kind,hidden,max_length").eq("form_id", f.id)) as { key: string; kind: string; hidden: boolean; max_length: number | null }[];
  const src = b.values && typeof b.values === "object" && !Array.isArray(b.values) ? (b.values as Record<string, unknown>) : {};
  const answers: Record<string, string | string[]> = {};
  for (const q of qs) {
    const raw = src[q.key];
    if (q.kind === "multi_choice" && Array.isArray(raw)) { const a = raw.map((x) => text(x, 200)).filter(Boolean); if (a.length) answers[q.key] = a; }
    else if (typeof raw === "string" && text(raw, maxLen(q))) answers[q.key] = text(raw, maxLen(q));
  }
  const row = must(await db().from("form_responses").select("id").eq("form_id", f.id).eq("contact_id", v.contactId).eq("draft", true).maybeSingle()) as { id: string } | null;
  if (row) must(await db().from("form_responses").update({ answers }).eq("id", row.id));
  else must(await db().from("form_responses").insert({ form_id: f.id, workspace_id: f.workspace_id, widget_id: f.widget_id, answers, draft: true, contact_id: v.contactId, contact_verified: true, device_id: v.deviceId }));
  return { ok: true };
}

export async function submitForm(v: Visitor, req: Request, b: Record<string, unknown>) {
  const f = await loadForm(v, b);
  // 함정 칸: 채워졌으면 성공처럼 답하고 아무것도 저장하지 않는다
  if (typeof b[TRAP_FIELD] === "string" && b[TRAP_FIELD] !== "") return { ok: true };

  const early = closedReason(f, true); // 잠김, 보관됨 같은 상태는 검증 전에 닫는다
  if (early) throw new HttpError(403, `form_closed:${early}`);
  const hash = ipHash(req);
  const since = new Date(Date.now() - RATE.windowMs).toISOString();
  const counted = async (col: string, val: string) =>
    (await db().from("form_responses").select("id", { count: "exact", head: true }).eq(col, val).gte("created_at", since)).count ?? 0;
  if ((hash && (await counted("ip_hash", hash)) >= RATE.max) || (await counted("device_id", v.deviceId)) >= RATE.max) throw new HttpError(429, "too_fast");

  const questions = must(await db().from("form_questions").select(QUESTION_COLS).eq("form_id", f.id).order("position")) as QuestionRow[];
  const answers = validateAnswers(questions, b.values);
  let verified = await isVerified(v, answers, questions);
  if (needsContact(f)) {
    // 코드 확인 전 제출은 거부한다. 확인했으면 응답을 이 고객(인증 연락처)에 잇는다(C1)
    if (!(await hasVerifiedContact(v))) throw new HttpError(403, "verify_required");
    verified = true;
  }
  const why = closedReason(f, verified);
  if (why) throw new HttpError(403, `form_closed:${why}`);
  // 예약 키 답: 같은 종류 질문의 답만 고객에 반영한다(키 name 이름, email 이메일, 키 phone 휴대폰)
  if (await formResponseLimitReached(v.workspace)) throw new HttpError(403, "claimable_limit"); // 연결 전 임시 워크스페이스의 설문 응답 한도
  const linked = (k: "name" | "email" | "phone") => { const q = questions.find((x) => x.key === k && x.kind === k && !x.hidden); const a = q && answers[k]; return typeof a === "string" ? a : null; };
  const em = linked("email"), ph = linked("phone");
  try {
    const r = await rpc<{ response_id: string; conversation_id: string }>("cmd_form_submit", {
      p_device: v.deviceId, p_form: f.id, p_answers: answers, p_body: composeBody(questions, answers, f.title),
      p_page_url: typeof b.page_url === "string" ? b.page_url.split("#")[0].slice(0, 500) : null, p_verified: verified, p_ip_hash: hash,
      p_name: linked("name"), p_email: em && normIdentity("email", em)?.value, p_phone: ph && normIdentity("phone", ph)?.value,
    });
    await autoReplyIfClaimable(v.workspace, v.deviceId, r.conversation_id, (k) => tr("ko", k), (a) => rpc("cmd_bot_reply", a)).catch((e) => console.error("claimable auto reply", (e as Error).message));
    if (questions.some((q) => q.kind === "consent" && answers[q.key])) {
      const c = must(await db().from("conversations").select("contact_id").eq("id", r.conversation_id).maybeSingle()) as { contact_id: string } | null;
      if (c) await recordConsents(v.workspace.id, c.contact_id, questions, answers, { form_id: f.id, response_id: r.response_id, site_id: f.widget_id });
    }
    // quiry link: 이 기기(설치 코드, 단독 주소, 문의 페이지)가 들고 온 링크 클릭을 설문을 낸 고객에 붙인다(응답 뒤에)
    if (b.qlk) {
      const ws0 = v.workspace.id, k0 = b.qlk, fid = f.id;
      after(async () => {
        const c = must(await db().from("conversations").select("contact_id").eq("id", r.conversation_id).maybeSingle()) as { contact_id: string } | null;
        await attributeClicks(ws0, c?.contact_id, k0, "form_submit", { form_id: fid, response_id: r.response_id, conversation_id: r.conversation_id });
      });
    }
    return { ok: true, ...r, done_message: f.done_message, popup_close_seconds: f.popup_close_seconds };
  } catch (e) {
    const m = /form_closed:(\w+)/.exec((e as Error).message); // 읽은 뒤 닫힌 경우
    if (m) throw new HttpError(403, `form_closed:${m[1]}`);
    if (/already_responded/.test((e as Error).message)) throw new HttpError(409, "already_responded");
    throw e;
  }
}
