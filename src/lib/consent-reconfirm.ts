// 2년 재확인 안내(요구 d946f88f): 광고 수신 동의(메일, 문자, 야간)가 2년, 4년, 6년째가 되는 고객에게 설정한 날(30일 또는 14일) 전부터 한 번씩 보낸다.
// 순수 계산과 순서 로직만 두고 DB, 발송은 deps 로 받는다(시험은 scripts/test-consent-reconfirm.ts, 실제 연결은 consent-reconfirm-job.ts).
import { reconfirmMail } from "./consent-notice-mail";
import { readNotice, readTerm } from "./term-settings";
import type { Block } from "./send-blocks";

const KST = 9 * 3600_000, DAY = 86400_000;
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const kstDay = (d: Date) => day(d.getTime() + KST);

// 재확인은 동의한 날(한국 시각 날짜)부터 2년마다다: 2년, 4년, 6년째 되는 날. 같은 날이 없으면(2월 29일) 3월 1일이고, 매번 원래 동의일에서 센다.
export function anniversary(grantedAt: Date, n: number): string {
  const [y, m, d] = kstDay(grantedAt).split("-").map(Number);
  return day(Date.UTC(y + 2 * n, m - 1, d));
}
// 오늘 뒤에 처음 오는 기한과 몇 번째인지
function nextDue(grantedAt: Date, now: Date): { n: number; due: string } {
  const today = kstDay(now);
  let n = 1;
  while (anniversary(grantedAt, n) <= today) n++;
  return { n, due: anniversary(grantedAt, n) };
}
export const dueOn = (grantedAt: Date, now: Date = grantedAt): string => nextDue(grantedAt, now).due;
// 오늘이 (다음 기한 - lead 일) 이상이고 그 기한 전이면 대상이다. 돌지 못한 날이 있어도 창 안에서 다시 잡힌다.
// 주기 키는 기한 날짜라 같은 동의의 같은 주기는 같은 키가 나오고, 다시 동의하면 그날부터 다시 센다.
export function reconfirmCycle(grantedAt: Date, now: Date, lead: number): string | null {
  const due = dueOn(grantedAt, now);
  return kstDay(now) >= day(Date.parse(due) - lead * DAY) ? due : null;
}
// 화면에 보일 상태: 기한이 다가왔거나(due) 지난 기한의 안내가 안 나갔으면(overdue) 그 날짜. sent 는 안내가 나간 주기 키다
export function reconfirmPending(grantedAt: Date, now: Date, lead: number, sent: Set<string>): { state: "due" | "overdue"; on: string } | null {
  const { n, due } = nextDue(grantedAt, now);
  if (kstDay(now) >= day(Date.parse(due) - lead * DAY)) return sent.has(due) ? null : { state: "due", on: due };
  if (n === 1) return null;
  const last = anniversary(grantedAt, n - 1);
  return sent.has(last) ? null : { state: "overdue", on: last };
}

export type Candidate = { contact_id: string; item_id: string; key: string; event_id: number | null; granted_at: Date };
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

export async function runReconfirm(deps: Deps, now: Date, newId: () => string = () => crypto.randomUUID()): Promise<Run> {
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
    const rows = due.flatMap((x) => { const t = mail.get(x.c.contact_id); return t ? [{ ...x, t }] : []; });
    out.skipped += due.length - rows.length; // 주소가 없거나 메일을 끈 고객. 고객 목록 동의 필터 '재확인 필요'에 남는다
    if (!rows.length) continue;
    const sites = new Map<string, Awaited<ReturnType<NonNullable<Deps["site"]>>>>();
    for (const r of rows) if (deps.site && !sites.has(r.c.item_id)) sites.set(r.c.item_id, await deps.site(w.id, r.c.item_id));
    // 사이트마다 한 묶음, 그 안에서 고객마다 한 통(함께 동의한 항목을 모은다)
    const groups = new Map<string, Map<string, typeof rows>>();
    for (const r of rows) {
      const k = sites.get(r.c.item_id)?.widgetId ?? "", by = groups.get(k) ?? new Map<string, typeof rows>();
      by.set(r.c.contact_id, [...(by.get(r.c.contact_id) ?? []), r]);
      groups.set(k, by);
    }
    for (const [k, by] of groups) {
      const mails = [...by.values()].map((rs) => {
        const si = sites.get(rs[0].c.item_id), t = rs[0].t;
        return { rs, item: { id: newId(), contact_id: t.contact_id, email: t.email, name: t.name, ...reconfirmMail(tpl, { site: si?.site ?? w.name, company: si?.company }, rs.map((r) => ({ key: r.c.key, on: r.c.granted_at }))) } };
      });
      await deps.send(w.id, mails.map((m) => m.item), mails[0].item.subject, k || null);
      for (const m of mails) for (const r of m.rs) {
        const res = await deps.record(w.id, { contact_id: r.c.contact_id, item_id: r.c.item_id, event_id: r.c.event_id, cycle_key: r.cycle, email: r.t.email, recipient_id: m.item.id });
        if (res === "ok") out.sent++; else out.skipped++;
      }
    }
  }
  return out;
}
