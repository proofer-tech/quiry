import "server-only";
// 운영자가 직접 챙겨야 하는 광고 수신 동의(메일, 문자, 야간). 고객 목록 동의 필터의 '재확인 필요'와 고객 상세가 같이 쓴다.
// reconfirm: 2년 재확인 기한이 다가왔거나 지났는데 안내가 안 나갔다(메일 주소 없음, 메일 끔, 자동 안내 꺼짐, Free).
// result: 동의나 철회를 했는데 메일 주소가 없거나 발송이 안 돼 처리 결과를 알리지 못했다. 최근 30일 것만 본다.
import { db, must, readAll, readIn } from "./db";
import { AD_KEYS } from "./consent-items-keys";
import { DAY, LOOKBACK_DAYS } from "./consent-result-notice";
import { kstDay, reconfirmPending } from "./consent-reconfirm";
import { readNotice } from "./term-settings";

export const RESULT_DUE_DAYS = 14;
export type Due = { reconfirm?: { state: "due" | "overdue"; on: string }; result?: { by: string } }; // by: 처리 결과를 알려야 하는 마지막 날
const SENT = new Set(["queued", "sending", "sent"]);

type Cur = { contact_id: string; item_id: string; event_id: number };
type Ev = { id: number; contact_id: string; item_id: string; occurred_at: string };
type Note = { id: string; contact_id: string; item_id: string; event_id: number | null; kind: string; cycle_key: string; status: string };

// 항목(광고 수신 동의가 아니면 비어 있다)마다 고객별 상태. 열쇠는 `${contact_id}:${item_id}`
export async function consentDue(wsId: string, itemIds: string[], o: { contactId?: string; now?: Date } = {}): Promise<Map<string, Due>> {
  const out = new Map<string, Due>();
  if (!itemIds.length) return out;
  const now = o.now ?? new Date();
  const ids = (must(await db().from("consent_items").select("id").eq("workspace_id", wsId).in("id", itemIds).in("template_key", AD_KEYS)) as { id: string }[]).map((i) => i.id);
  if (!ids.length) return out;
  const ws = must(await db().from("workspaces").select("settings").eq("id", wsId).single()) as { settings: unknown };
  const lead = readNotice(ws.settings).reconfirm;
  // supabase 빌더의 타입이 깊어 제네릭 대신 any 로 조건 하나를 덧붙인다
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const one = (q: any): any => (o.contactId ? q.eq("contact_id", o.contactId) : q);
  const [cur, notes, recent] = await Promise.all([
    readAll<Cur>(() => one(db().from("consents").select("contact_id,item_id,event_id").eq("workspace_id", wsId).eq("status", "granted").in("item_id", ids).not("event_id", "is", null)), ["contact_id", "item_id"]),
    readAll<Note>(() => one(db().from("consent_notices").select("id,contact_id,item_id,event_id,kind,cycle_key,status").eq("workspace_id", wsId).in("item_id", ids).in("kind", ["reconfirm", "result"])), ["id"]),
    readAll<Ev>(() => one(db().from("consent_events").select("id,contact_id,item_id,occurred_at").eq("workspace_id", wsId).in("item_id", ids).is("import_id", null).is("meta->>import_id", null).is("undone_at", null).eq("history_only", false).gte("occurred_at", new Date(now.getTime() - LOOKBACK_DAYS * DAY).toISOString())), ["id"]),
  ]);
  const at = new Map((await readIn<{ id: number; occurred_at: string }>(cur.map((c) => String(c.event_id)), (p) => db().from("consent_events").select("id,occurred_at").in("id", p).is("undone_at", null).eq("history_only", false), ["id"])).map((e) => [e.id, e.occurred_at]));
  const put = (k: string, v: Due) => out.set(k, { ...out.get(k), ...v });
  const sent = new Map<string, Set<string>>(), resultSent = new Set<number>(), resultFailed = new Set<number>();
  for (const n of notes) {
    if (n.kind === "result") { if (n.event_id !== null) (SENT.has(n.status) ? resultSent : resultFailed).add(n.event_id); continue; }
    if (!SENT.has(n.status)) continue;
    const k = `${n.contact_id}:${n.item_id}`;
    sent.set(k, (sent.get(k) ?? new Set()).add(n.cycle_key));
  }
  for (const c of cur) {
    const granted = at.get(c.event_id), k = `${c.contact_id}:${c.item_id}`;
    const p = granted ? reconfirmPending(new Date(granted), now, lead, sent.get(k) ?? new Set()) : null;
    if (p) put(k, { reconfirm: p });
  }
  const latest = new Map<string, Ev>();
  for (const e of recent) { const k = `${e.contact_id}:${e.item_id}`; if (e.id > (latest.get(k)?.id ?? 0)) latest.set(k, e); }
  const open = [...latest].filter(([, e]) => !resultSent.has(e.id));
  const mailed = new Set((await readIn<{ contact_id: string }>([...new Set(open.map(([, e]) => e.contact_id))], (p) => db().from("contact_identities").select("contact_id").eq("workspace_id", wsId).eq("kind", "email").in("contact_id", p), ["id"])).map((i) => i.contact_id));
  for (const [k, e] of open) if (!mailed.has(e.contact_id) || resultFailed.has(e.id)) put(k, { result: { by: kstDay(new Date(Date.parse(e.occurred_at) + RESULT_DUE_DAYS * DAY)) } });
  return out;
}
