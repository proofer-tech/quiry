import "server-only";
import { db, must } from "./db";
import { planLimit } from "./plan-table";

// 설정 > 요금제 화면의 크레딧 읽기(티켓 04271e62). 장부는 credit_usage, credit_log(20261222031000)가 읽는다.
export const METERS = ["conversation", "form_response", "send_mail", "link_click", "consent", "api", "sms", "lms", "alimtalk"] as const;
export const RATE_TABLE: { meter: string; rate: number | null }[] = [
  { meter: "conversation", rate: 90 }, { meter: "form_response", rate: 30 }, { meter: "send_mail", rate: 10 }, { meter: "link_click", rate: 1 },
  { meter: "consent", rate: 1 }, { meter: "api", rate: null }, { meter: "sms", rate: 900 }, { meter: "lms", rate: 2250 }, { meter: "alimtalk", rate: 650 },
];

/** KST 달 문자열(YYYY-MM)의 [시작, 다음 달 시작) ISO */
export function kstMonth(ym?: string, now = Date.now()): { ym: string; from: string; to: string } {
  const k = new Date(now + 9 * 3600_000);
  const m = ym && /^\d{4}-(0[1-9]|1[0-2])$/.test(ym) ? ym : `${k.getUTCFullYear()}-${String(k.getUTCMonth() + 1).padStart(2, "0")}`;
  const [y, mo] = m.split("-").map(Number);
  const at = (yy: number, mm: number) => new Date(Date.UTC(yy, mm - 1, 1) - 9 * 3600_000).toISOString();
  return { ym: m, from: at(y, mo), to: mo === 12 ? at(y + 1, 1) : at(y, mo + 1) };
}

export type Usage = { meter: string; qty: number; credits: number };
export async function creditUsage(ws: string, ym?: string): Promise<Usage[]> {
  const m = kstMonth(ym);
  const rows = must(await db().rpc("credit_usage", { p_ws: ws, p_from: m.from, p_to: m.to })) as { meter: string; qty: number; credits: number }[];
  return rows.map((r) => ({ meter: r.meter, qty: Number(r.qty), credits: Number(r.credits) })).sort((a, b) => b.credits - a.credits);
}

/** 다음 7일 안에 나갈 예약 발송 메일의 예정 차감. 가장 이른 예약 한 건의 일시와 통수를 함께 준다. */
export async function creditUpcoming(ws: string, now = Date.now()): Promise<{ credits: number; mails: number; firstAt: string | null; firstMails: number }> {
  const rows = must(await db().from("sends").select("scheduled_at,recipient_count").eq("workspace_id", ws).eq("status", "scheduled")
    .gte("scheduled_at", new Date(now).toISOString()).lt("scheduled_at", new Date(now + 7 * 86400_000).toISOString()).order("scheduled_at").limit(200)) as { scheduled_at: string; recipient_count: number }[];
  const mails = rows.reduce((a, r) => a + (r.recipient_count ?? 0), 0);
  return { credits: mails * 10, mails, firstAt: rows[0]?.scheduled_at ?? null, firstMails: rows[0]?.recipient_count ?? 0 };
}

export type LogRow = { id: number; at: string; reason: string; meter: string | null; delta: number; bal: number; n: number; text: string | null };
type Raw = { id: number; created_at: string; reason: string; meter: string | null; ref_type: string | null; ref_id: string | null; delta: number; bal: number };
const HOURLY = new Set(["link_click", "consent"]);
export const LOG_PAGE = 60;

/**
 * 사용 기록 한 쪽. 같은 ref 의 차감이 여러 묶음에 걸친 줄은 하나로 합치고, 링크 클릭과 동의 기록은 같은 시각(KST 시 단위)끼리,
 * 발송 메일은 같은 발송 건끼리 한 줄로 묶는다. 줄 수는 원장 줄 기준이라 쪽 경계에서 묶음이 둘로 갈릴 수 있다.
 * ponytail: 되감은 잔액은 창 함수로 전체 원장을 훑는다. 원장이 수십만 줄이 되면 일 단위 잔액 스냅샷 표를 둔다.
 */
export async function creditLog(ws: string, ym: string | undefined, meter: string | null, before: number | null): Promise<{ rows: LogRow[]; next: number | null }> {
  const m = kstMonth(ym);
  const raw = (must(await db().rpc("credit_log", { p_ws: ws, p_from: m.from, p_to: m.to, p_meter: meter, p_before: before, p_limit: LOG_PAGE })) as Raw[]).map((r) => ({ ...r, delta: Number(r.delta), bal: Number(r.bal), id: Number(r.id) }));
  const next = raw.length === LOG_PAGE ? raw[raw.length - 1].id : null;
  const recIds = [...new Set(raw.filter((r) => r.meter === "send_mail" && r.ref_id).map((r) => r.ref_id as string))];
  const sendOf = new Map<string, { id: string; subject: string }>();
  if (recIds.length) {
    const rec = must(await db().from("send_recipients").select("id,send_id,sends(subject)").in("id", recIds)) as unknown as { id: string; send_id: string; sends: { subject: string } | { subject: string }[] | null }[];
    for (const r of rec) { const s = Array.isArray(r.sends) ? r.sends[0] : r.sends; sendOf.set(r.id, { id: r.send_id, subject: s?.subject ?? "" }); }
  }
  const out: LogRow[] = [];
  const key = (r: Raw) => {
    const hour = r.created_at.slice(0, 13);
    if (r.reason === "consume" && r.meter && HOURLY.has(r.meter)) return `${r.meter}|${hour}`;
    if (r.reason === "consume" && r.meter === "send_mail" && r.ref_id && sendOf.has(r.ref_id)) return `mail|${sendOf.get(r.ref_id)!.id}`;
    if (r.reason === "consume" || r.reason === "refund") return `${r.reason}|${r.meter}|${r.ref_type}|${r.ref_id}`;
    return `row|${r.id}`;
  };
  const idx = new Map<string, LogRow>();
  const refs = new Map<string, Set<string>>();
  for (const r of raw) {
    const k = key(r);
    const ex = idx.get(k);
    if (ex) {
      ex.delta += r.delta;
      ex.bal = Math.min(ex.bal, r.bal); // 더 오래된 줄의 직후 잔액이 더 작다(차감만 묶였을 때)
      const set = refs.get(k)!;
      if (r.ref_id && !set.has(r.ref_id)) { set.add(r.ref_id); ex.n++; }
      continue;
    }
    const sd = r.meter === "send_mail" && r.ref_id ? sendOf.get(r.ref_id) : undefined;
    const row: LogRow = { id: r.id, at: r.created_at, reason: r.reason, meter: r.meter, delta: r.delta, bal: r.bal, n: 1, text: sd?.subject ?? null };
    idx.set(k, row); refs.set(k, new Set(r.ref_id ? [r.ref_id] : []));
    out.push(row);
  }
  return { rows: out, next };
}

export const monthlyOf = (w: { plan: string; plan_override: unknown }) => planLimit(w, "monthly_credits");
export async function creditBalance(ws: string): Promise<number> {
  const r = must(await db().from("workspaces").select("credit_balance").eq("id", ws).single()) as { credit_balance: number };
  return Number(r.credit_balance);
}
