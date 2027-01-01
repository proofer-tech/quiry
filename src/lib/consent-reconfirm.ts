// 2년 재확인 안내(요구 d946f88f): 광고 수신 동의 2년째가 되는 고객에게 설정한 날(30일 또는 14일) 전부터 한 번 보낸다.
// 순수 계산과 순서 로직만 두고 DB, 발송은 deps 로 받는다(시험은 scripts/test-consent-reconfirm.ts, 실제 연결은 consent-reconfirm-job.ts).
import { fillNotice, type NoticeFacts } from "./consent-notice";
import { readNotice, readTerm } from "./term-settings";
import type { Block } from "./send-blocks";

const KST = 9 * 3600_000, DAY = 86400_000;
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const kstDay = (d: Date) => day(d.getTime() + KST);

// 동의한 날(한국 시각 날짜)로부터 2년째 되는 날. 같은 날이 없으면(2월 29일) 3월 1일.
export function dueOn(grantedAt: Date): string {
  const [y, m, d] = kstDay(grantedAt).split("-").map(Number);
  return day(Date.UTC(y + 2, m - 1, d));
}
// 오늘이 (2년째 되는 날 - lead 일) 이상이고 2년째 되는 날 전이면 대상이다. 돌지 못한 날이 있어도 창 안에서 다시 잡힌다.
// 주기 키는 2년째 되는 날이라 같은 동의는 같은 키가 나오고, 다시 동의하면 새 키가 나온다.
export function reconfirmCycle(grantedAt: Date, now: Date, lead: number): string | null {
  const due = dueOn(grantedAt), today = kstDay(now);
  return today >= day(Date.parse(due) - lead * DAY) && today < due ? due : null;
}

export type Candidate = { contact_id: string; item_id: string; event_id: number | null; granted_at: Date };
export type Target = { contact_id: string; email: string; name: string | null };
export type Notice = { contact_id: string; item_id: string; event_id: number | null; cycle_key: string; email: string; recipient_id: string };
export type Ws = { id: string; name: string; plan: string; plan_override?: unknown; workspace_app_packs?: { pack: string }[]; settings: unknown };
export type Deps = {
  workspaces(): Promise<Ws[]>;
  sendOn(wsId: string): Promise<boolean>;
  candidates(wsId: string): Promise<Candidate[]>;
  done(wsId: string): Promise<Set<string>>; // 이미 보낸 `${contact}:${item}:${cycle}`
  targets(wsId: string, contactIds: string[]): Promise<Target[]>; // 쓸 수 있는 주소가 있고 메일 받기를 끄지 않은 고객
  template(): Promise<{ subject: string; blocks: Block[] } | null>;
  // 항목이 속한 사이트. 그룹을 사이트별로 나눈다. 이름과 회사는 noticeFromSite 의 names 다(사이트가 없으면 워크스페이스 이름)
  site?(wsId: string, itemId: string): Promise<{ widgetId: string; site?: string; company?: string } | null>;
  send(wsId: string, items: { id: string; contact_id: string; email: string; name: string | null; subject: string; blocks: Block[] }[], subject: string, widgetId?: string | null): Promise<void>;
  record(wsId: string, n: Notice): Promise<"ok" | "dup">;
};
export type Run = { workspaces: number; sent: number; skipped: number };

export async function runReconfirm(deps: Deps, now: Date, labels: NoticeFacts["labels"] = { sender: "", request: "", requestedOn: "", result: "" }, newId: () => string = () => crypto.randomUUID()): Promise<Run> {
  const out: Run = { workspaces: 0, sent: 0, skipped: 0 };
  const tpl = await deps.template();
  if (!tpl) return out;
  for (const w of await deps.workspaces()) {
    if (!readTerm(w.settings, w).reconfirm.on) continue; // Business 가 아니거나 재확인이 꺼진 곳
    if (!(await deps.sendOn(w.id))) continue;
    out.workspaces++;
    const lead = readNotice(w.settings).reconfirm;
    const done = await deps.done(w.id);
    const due = (await deps.candidates(w.id)).flatMap((c) => { const cycle = reconfirmCycle(c.granted_at, now, lead); return cycle && !done.has(`${c.contact_id}:${c.item_id}:${cycle}`) ? [{ c, cycle }] : []; });
    if (!due.length) continue;
    const mail = new Map((await deps.targets(w.id, [...new Set(due.map((x) => x.c.contact_id))])).map((t) => [t.contact_id, t]));
    const rows = due.flatMap((x) => { const t = mail.get(x.c.contact_id); return t ? [{ ...x, t, id: newId() }] : []; });
    out.skipped += due.length - rows.length;
    if (!rows.length) continue;
    const sites = new Map<string, Awaited<ReturnType<NonNullable<Deps["site"]>>>>();
    for (const r of rows) if (deps.site && !sites.has(r.c.item_id)) sites.set(r.c.item_id, await deps.site(w.id, r.c.item_id));
    const groups = new Map<string, typeof rows>();
    for (const r of rows) { const k = sites.get(r.c.item_id)?.widgetId ?? ""; groups.set(k, [...(groups.get(k) ?? []), r]); }
    for (const [k, rs] of groups) {
      const items = rs.map((r) => { const si = sites.get(r.c.item_id); return { id: r.id, contact_id: r.t.contact_id, email: r.t.email, name: r.t.name, ...fillNotice("consent_reconfirm", tpl, { site: si?.site ?? w.name, company: si?.company, requestLabel: "", requestedOn: r.c.granted_at, labels }) }; });
      await deps.send(w.id, items, items[0].subject, k || null);
    }
    for (const r of rows) {
      const res = await deps.record(w.id, { contact_id: r.c.contact_id, item_id: r.c.item_id, event_id: r.c.event_id, cycle_key: r.cycle, email: r.t.email, recipient_id: r.id });
      if (res === "ok") out.sent++; else out.skipped++;
    }
  }
  return out;
}
