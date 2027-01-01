import "server-only";
import { loadPlanTable } from "./plan-load";
import { db, must, readIn } from "./db";
import { fillNotice } from "./consent-notice";
import { DAY, RESULT_ITEM_KEY, dueEvents, oneDaily, noticeCycleKey, noticeGate, noticeRecipientId, type EventLite } from "./consent-result-notice";
import { addGroupRecipients, loadSendWs, noticeFromSite, type GroupItem } from "./send-data";
import { listTemplates } from "./send-templates";
import { rpc } from "./db";
import { t } from "./i18n";

// 처리 결과 자동 통지 작업(cron 이 10분마다 부른다). 동의나 철회가 기록되면 설정한 때(바로, 7일 안)에 시스템 템플릿 consent_result 로
// 그룹 발송(주 단위)에 받는 사람을 더하고, 같은 이벤트에 한 번만 보내도록 안내 기록(consent_notices, 고유 키)을 남긴다.
// ponytail: 워크스페이스를 전부 훑는다. 자동 통지를 켠 곳이 수백 곳이 되면 settings 조건을 DB 쪽으로 옮긴다.
type Ws = { id: string; plan: string | null; plan_override?: unknown; workspace_app_packs?: { pack: string }[]; settings: unknown };
export type JobResult = { workspaces: number; sent: number; skipped: number };

export async function runResultNotices(now = new Date(), only?: string): Promise<JobResult> {
  const out: JobResult = { workspaces: 0, sent: 0, skipped: 0 };
  await loadPlanTable();
  let q = db().from("workspaces").select("id,plan,plan_override,settings,workspace_app_packs(pack)").not("settings->term->auto_notice", "is", null);
  if (only) q = q.eq("id", only);
  for (const w of must(await q) as Ws[]) {
    try { const r = await noticeWorkspace(w, now); out.workspaces++; out.sent += r.sent; out.skipped += r.skipped; }
    catch (e) { console.error("[consent-result]", w.id, e); }
  }
  return out;
}

export async function noticeWorkspace(w: Ws, now: Date): Promise<{ sent: number; skipped: number }> {
  const ws = await loadSendWs(w.id);
  const gate = noticeGate({ settings: w.settings, plan: w, sendEnabled: ws.send_enabled });
  if (!gate || ws.locked) return { sent: 0, skipped: 0 };
  // 동의 항목은 사이트마다 있어 사이트별 marketing_email 항목을 하나씩 처리한다(통지 기록도 그 항목 기준)
  const found = must(await db().from("consent_items").select("id").eq("workspace_id", w.id).eq("template_key", RESULT_ITEM_KEY).order("created_at").order("id")) as { id: string }[];
  const out = { sent: 0, skipped: 0 };
  for (const item of found) { const r = await noticeItem(w, ws, gate, item, now); out.sent += r.sent; out.skipped += r.skipped; }
  return out;
}

async function noticeItem(w: Ws, ws: Awaited<ReturnType<typeof loadSendWs>>, gate: NonNullable<ReturnType<typeof noticeGate>>, item: { id: string }, now: Date): Promise<{ sent: number; skipped: number }> {
  const since = new Date(Math.max(gate.since.getTime(), now.getTime() - 31 * 86400_000)).toISOString();
  const rows = must(await db().from("consent_events").select("id,contact_id,kind,occurred_at").eq("workspace_id", w.id).eq("item_id", item.id)
    // 가져온 이력은 통지하지 않는다. DB 에서 걸러야 가져온 건이 많아도 limit 안에서 진짜 동의가 밀리지 않는다. meta 조건은 import_id 열이 생기기 전의 가져오기다
    .is("import_id", null).is("meta->>import_id", null).is("undone_at", null).eq("history_only", false)
    .gte("occurred_at", since).order("id").limit(500)) as (EventLite & { contact_id: string })[];
  if (!rows.length) return { sent: 0, skipped: 0 };
  const done = new Set((must(await db().from("consent_notices").select("event_id").eq("workspace_id", w.id).eq("kind", "result").in("event_id", rows.map((r) => r.id))) as { event_id: number }[]).map((r) => r.event_id));
  const rowsC = rows as (EventLite & { contact_id: string })[];
  const due0 = dueEvents(rowsC, done, gate, now) as (EventLite & { contact_id: string })[];
  if (!due0.length) return { sent: 0, skipped: 0 };
  // 같은 연락처에는 하루 1통: 24시간 안에 결과 통지를 만든 연락처는 오늘 건너뛴다
  const dayAgo = new Date(now.getTime() - DAY).toISOString();
  const recent = new Set((await readIn<{ contact_id: string }>([...new Set(due0.map((e) => e.contact_id))], (p) => db().from("consent_notices").select("contact_id").eq("workspace_id", w.id).eq("kind", "result").gte("created_at", dayAgo).in("contact_id", p), ["id"])).map((r) => r.contact_id));
  const due = oneDaily(due0, rowsC, recent);
  if (!due.length) return { sent: 0, skipped: due0.length };
  const tpl = (await listTemplates(w.id, "mail")).find((x) => x.system && x.system_key === "consent_result");
  if (!tpl) return { sent: 0, skipped: due.length };
  const cids = [...new Set(due.map((e) => rows.find((r) => r.id === e.id)!.contact_id))];
  const ids = await readIn<{ contact_id: string; value: string }>(cids, (p) => db().from("contact_identities").select("contact_id,value").eq("workspace_id", w.id).eq("kind", "email").in("contact_id", p), ["id"]);
  const names = await readIn<{ id: string; name: string | null }>(cids, (p) => db().from("contacts").select("id,name").eq("workspace_id", w.id).in("id", p), ["id"]);
  if (!process.env.SUPABASE_SECRET_KEY) throw new Error("SUPABASE_SECRET_KEY is required");
  const L = "ko" as const;
  // 항목이 속한 사이트의 이름, 보내는 사람, 꼬리말을 쓴다. 보내는 사람을 연결하지 않은 사이트는 예전처럼 워크스페이스 값이다
  const wid = (must(await db().from("consent_items").select("widget_id").eq("workspace_id", w.id).eq("id", item.id).maybeSingle()) as { widget_id: string | null } | null)?.widget_id ?? null;
  const nf = wid ? await noticeFromSite(w.id, wid) : null;
  const site = nf?.linked ? nf.site : ws.name, company = nf?.linked ? nf.footer.company : ws.sender.company;
  const labels = { sender: t(L, "term.n.tbl.sender"), request: t(L, "term.n.tbl.request"), requestedOn: t(L, "term.n.tbl.on"), result: t(L, "term.n.tbl.result") };
  const items: (GroupItem & { event: EventLite & { contact_id: string } })[] = [];
  for (const e of due) {
    const ev = rows.find((r) => r.id === e.id)!;
    const email = ids.find((i) => i.contact_id === ev.contact_id)?.value;
    if (!email) continue; // 메일 주소가 없는 고객은 이 통지를 보낼 수 없다
    const f = fillNotice("consent_result", tpl, { site, company, requestLabel: t(L, "term.n.tbl.reqName"), requestedOn: new Date(ev.occurred_at), resultLabel: t(L, ev.kind === "granted" ? "term.n.tbl.resName" : "term.n.tbl.resWd"), labels });
    items.push({ id: noticeRecipientId(ev.id, process.env.SUPABASE_SECRET_KEY ?? ""), contact_id: ev.contact_id, email, name: names.find((n) => n.id === ev.contact_id)?.name ?? null, subject: f.subject, blocks: f.blocks, event: ev });
  }
  if (!items.length) return { sent: 0, skipped: due.length };
  // 받는 사람 id 가 이벤트마다 정해져 있어 같은 이벤트를 다시 더해도 한 줄이다(on conflict do nothing). 그룹에 먼저 더하고 기록을 남긴다
  await addGroupRecipients(w.id, { type: "system" }, { kind: "result", subject: items[0].subject ?? "", items, at: now, widgetId: wid }); // 연결이 없어도 사이트를 남긴다: 보낼 때 사이트의 주소 설정을 읽는다
  let sent = 0;
  for (const i of items) {
    try {
      await rpc("cmd_consent_notice", { p_ws: w.id, p_actor: null, p_action: "record", p_args: { contact_id: i.contact_id, item_id: item.id, event_id: i.event.id, kind: "result", cycle_key: noticeCycleKey(i.event.id), email: i.email, recipient_id: i.id } });
      sent++;
    } catch (e) { if ((e as { code?: string }).code !== "23505") throw e; } // 이미 보낸 이벤트
  }
  return { sent, skipped: due.length - sent };
}
