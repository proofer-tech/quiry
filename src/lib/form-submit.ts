import "server-only";
import { createHash } from "node:crypto";
import { db, must, rpc } from "./db";
import { normIdentity } from "./identity";
import { HttpError, type Visitor } from "./widget";

// 설문 제출 경로. 응답 1행, 받은 문의 대화 1개(시작점 = 설문 id), 새 문의 이벤트는 cmd_form_submit 한 트랜잭션이 만든다.
// 알림은 conversation.opened 하나뿐이고 설문별 설정은 notify/operator.ts 가 form_id 로 판정한다.

export type FormRow = {
  id: string; workspace_id: string; widget_id: string; title: string; status: string; submit_by: string;
  notify_mode: string; notify_config: { enabled?: boolean };
};
export type QuestionRow = { key: string; kind: string; label: string; required: boolean; hidden: boolean; options: unknown };

// 제한: 같은 기기 또는 같은 IP 가 10분에 5번(함정 칸이 채워진 시도는 저장하지 않아 세지 않는다)
export const RATE = { windowMs: 10 * 60_000, max: 5 };
// 함정 칸 이름. 위젯과 폼 페이지가 사람 눈에 안 보이게 그리고, 사람은 못 채운다
export const TRAP_FIELD = "website";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

// 보이는 질문은 필수와 종류별 형식을 검사하고, 숨긴 질문은 openForm values 로 받은 값을 그대로(길이만 자르고) 저장한다.
// 설문에 없는 키는 버린다. 틀리면 HttpError(400, "invalid_answer:<키>")
export function validateAnswers(questions: QuestionRow[], values: unknown): Record<string, string | string[]> {
  const src = values && typeof values === "object" && !Array.isArray(values) ? (values as Record<string, unknown>) : {};
  const out: Record<string, string | string[]> = {};
  for (const q of questions) {
    const raw = src[q.key];
    if (q.hidden) { const s = text(raw, 1000); if (s) out[q.key] = s; continue; }
    const bad = () => new HttpError(400, `invalid_answer:${q.key}`);
    if (q.kind === "multi_choice") {
      const opts = Array.isArray(q.options) ? q.options.map(String) : [];
      const arr = Array.isArray(raw) ? raw.map((x) => text(x, 200)).filter(Boolean) : [];
      if (arr.some((x) => !opts.includes(x))) throw bad();
      if (!arr.length) { if (q.required) throw bad(); continue; }
      out[q.key] = [...new Set(arr)];
      continue;
    }
    const s = text(raw, q.kind === "long_text" ? 4000 : 500);
    if (!s) { if (q.required) throw bad(); continue; }
    if (q.kind === "email" && !EMAIL.test(s)) throw bad();
    if (q.kind === "phone" && !normIdentity("phone", s)) throw bad();
    if (q.kind === "single_choice" && !(Array.isArray(q.options) ? q.options.map(String) : []).includes(s)) throw bad();
    out[q.key] = s;
  }
  return out;
}

// 받은 문의 첫 메시지 본문: 질문 순서대로 "라벨: 값"
export function composeBody(questions: QuestionRow[], answers: Record<string, string | string[]>, title: string) {
  const lines = questions.filter((q) => !q.hidden && answers[q.key] !== undefined)
    .map((q) => `${q.label || q.key}: ${Array.isArray(answers[q.key]) ? (answers[q.key] as string[]).join(", ") : answers[q.key]}`);
  return lines.join("\n").slice(0, 8000) || title;
}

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

export async function submitForm(v: Visitor, req: Request, b: Record<string, unknown>) {
  const id = typeof b.form_id === "string" ? b.form_id : "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "form_not_found");
  const f = must(await db().from("forms").select("id,workspace_id,widget_id,title,status,submit_by,notify_mode,notify_config")
    .eq("id", id).eq("workspace_id", v.workspace.id).maybeSingle()) as FormRow | null;
  if (!f) throw new HttpError(404, "form_not_found");
  // 함정 칸: 채워졌으면 성공처럼 답하고 아무것도 저장하지 않는다
  if (typeof b[TRAP_FIELD] === "string" && b[TRAP_FIELD] !== "") return { ok: true };

  const early = closedReason(f, true); // 잠김, 보관됨 같은 상태는 검증 전에 닫는다
  if (early) throw new HttpError(403, `form_closed:${early}`);
  const hash = ipHash(req);
  const since = new Date(Date.now() - RATE.windowMs).toISOString();
  const counted = async (col: string, val: string) =>
    (await db().from("form_responses").select("id", { count: "exact", head: true }).eq(col, val).gte("created_at", since)).count ?? 0;
  if ((hash && (await counted("ip_hash", hash)) >= RATE.max) || (await counted("device_id", v.deviceId)) >= RATE.max) throw new HttpError(429, "too_fast");

  const questions = must(await db().from("form_questions").select("key,kind,label,required,hidden,options").eq("form_id", f.id).order("position")) as QuestionRow[];
  const answers = validateAnswers(questions, b.values);
  const verified = await isVerified(v, answers, questions);
  const why = closedReason(f, verified);
  if (why) throw new HttpError(403, `form_closed:${why}`);
  try {
    const r = await rpc<{ response_id: string; conversation_id: string }>("cmd_form_submit", {
      p_device: v.deviceId, p_form: f.id, p_answers: answers, p_body: composeBody(questions, answers, f.title),
      p_page_url: typeof b.page_url === "string" ? b.page_url.slice(0, 500) : null, p_verified: verified, p_ip_hash: hash,
    });
    return { ok: true, ...r };
  } catch (e) {
    const m = /form_closed:(\w+)/.exec((e as Error).message); // 읽은 뒤 닫힌 경우
    if (m) throw new HttpError(403, `form_closed:${m[1]}`);
    throw e;
  }
}
