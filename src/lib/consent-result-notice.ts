// 처리 결과 자동 통지의 순수 규칙(시험 대상): 보낼 시점과 보낼지 말지. DB 와 발송은 consent-result-job.ts 가 맡는다.
// 대상 이벤트는 광고 수신 동의 항목의 consent.granted(granted) 와 consent.withdrawn(withdrawn) 이고, 같은 이벤트에는 한 번만 보낸다(기록 고유 키 cycle_key = e<이벤트 id>).
import { createHmac } from "node:crypto";
import { AD_KEYS } from "./consent-items-keys";
import { readNotice, readTerm } from "./term-settings";
import type { PlanRef } from "./plan-table";

export const DAY = 86400_000;
// 통지 대상은 광고 수신 동의 항목 셋이다(정보통신망법 제50조 제7항). 문자 발송 전이라 셋 다 메일로 알린다
export const RESULT_ITEM_KEYS = AD_KEYS;
// 하루 1통 상한 때문에 미룬 통지가 14일을 넘기지 않게, 이만큼 지난 이벤트가 있으면 상한을 보지 않는다
export const URGENT_DAYS = 12;
export const LOOKBACK_DAYS = 30; // 켜기 전이나 오래전 이벤트를 뒤늦게 쏟아내지 않는다

// 보낼 시점: 바로(now) 는 기록된 때, 7일 안(d7) 은 기록하고 7일 뒤. 법정 기한 안이다(D27).
export const noticeDueAt = (occurredAt: Date, when: "now" | "d7"): Date => new Date(occurredAt.getTime() + (when === "d7" ? 7 * DAY : 0));
export const noticeCycleKey = (eventId: number) => `e${eventId}`;
// 같은 이벤트 묶음은 같은 받는 사람 id 라 두 번 들어가지 않는다. id 는 수신 거부 링크에 들어가는 토큰이라(영숫자 16~24자) 이벤트 번호만으로 짐작되면 안 되고, 서버 비밀로 HMAC 한다.
export const noticeRecipientId = (eventIds: number | number[], secret: string) => createHmac("sha256", secret).update(`consent-result:${[eventIds].flat().sort((a, b) => a - b).join(",")}`).digest("hex").slice(0, 24);

export type Gate = { settings: unknown; plan: PlanRef; sendEnabled: boolean };
// Business 만, 자동 통지가 켜져 있고 발송이 켜져 있을 때만 보낸다(needs_send 규칙). 켠 시각이 없으면 보내지 않는다.
export function noticeGate(g: Gate): { when: "now" | "d7"; since: Date } | null {
  const a = readTerm(g.settings, g.plan).autoNotice;
  if (!a.on || !g.sendEnabled || !a.at) return null;
  return { when: readNotice(g.settings).result, since: new Date(a.at) };
}

export type EventLite = { id: number; kind: "granted" | "withdrawn"; occurred_at: string };
// 지금 보낼 이벤트만 고른다: 켠 뒤에 기록됐고, 너무 오래되지 않았고, 시점이 지났고, 이미 보낸 기록이 없는 것
export function dueEvents(events: EventLite[], done: Set<number>, gate: { when: "now" | "d7"; since: Date }, now: Date): EventLite[] {
  const floor = Math.max(gate.since.getTime(), now.getTime() - LOOKBACK_DAYS * DAY);
  return events.filter((e) => {
    const at = new Date(e.occurred_at);
    return !done.has(e.id) && at.getTime() >= floor && noticeDueAt(at, gate.when).getTime() <= now.getTime();
  });
}

// 한 고객의 통지는 한 통에 모은다. 항목마다 가장 새 이벤트 하나만 알린다(옛 이벤트는 다시 보내지 않아 지금 상태가 나간다).
// 보낼 시점이 된 항목이 하나라도 있으면, 아직 안 알린 다른 항목도 같이 싣는다(7일 뒤보다 일찍 알리는 것은 기한 안이다).
// 24시간 안에 이미 보낸 고객은 다음 날 다시 본다. 단 URGENT_DAYS 가 지난 것이 있으면 바로 보낸다.
export type ResultEvent = EventLite & { contact_id: string; item_id: string };
export function bundleDue<T extends ResultEvent>(all: T[], done: Set<number>, gate: { when: "now" | "d7"; since: Date }, now: Date, recent: Set<string>): T[][] {
  const latest = new Map<string, T>();
  for (const e of all) { const k = `${e.contact_id}:${e.item_id}`; if (e.id > (latest.get(k)?.id ?? 0)) latest.set(k, e); }
  const floor = Math.max(gate.since.getTime(), now.getTime() - LOOKBACK_DAYS * DAY);
  const byContact = new Map<string, T[]>();
  for (const e of [...latest.values()].sort((a, b) => a.id - b.id)) {
    if (done.has(e.id) || Date.parse(e.occurred_at) < floor) continue;
    byContact.set(e.contact_id, [...(byContact.get(e.contact_id) ?? []), e]);
  }
  return [...byContact].flatMap(([contact, es]) => {
    if (!dueEvents(es, done, gate, now).length) return [];
    if (recent.has(contact) && !es.some((e) => now.getTime() - Date.parse(e.occurred_at) >= URGENT_DAYS * DAY)) return [];
    return [es];
  });
}
