import "server-only";
import { loadPlanTable } from "./plan-load";
import { db, must, readAll, readIn, rpc } from "./db";
import { resultMail } from "./consent-notice-mail";
import { DAY, RESULT_ITEM_KEYS, bundleDue, noticeCycleKey, noticeGate, noticeRecipientId, type ResultEvent } from "./consent-result-notice";
import { addGroupRecipients, loadSendWs, noticeFromSite, type GroupItem } from "./send-data";
import { listTemplates } from "./send-templates";

// 처리 결과 자동 통지 작업(cron 이 10분마다 부른다). 동의나 철회가 기록되면 설정한 때(바로, 7일 안)에 시스템 템플릿 consent_result 로
// 그룹 발송(주 단위)에 받는 사람을 더한다(한 고객의 여러 항목은 한 통). 같은 이벤트에 한 번만 보내도록 안내 기록(consent_notices, 고유 키)을 남긴다.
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
  // 동의 항목은 사이트마다 있어 사이트별로 광고 수신 동의 항목을 모아 처리한다(통지 기록은 항목 기준)
  const found = must(await db().from("consent_items").select("id,template_key,widget_id").eq("workspace_id", w.id).in("template_key", RESULT_ITEM_KEYS).order("created_at").order("id")) as Item[];
  const sites = new Map<string | null, Item[]>();
  for (const i of found) sites.set(i.widget_id, [...(sites.get(i.widget_id) ?? []), i]);
  const out = { sent: 0, skipped: 0 };
  for (const [wid, items] of sites) { const r = await noticeSite(w, gate, wid, items, now); out.sent += r.sent; out.skipped += r.skipped; }
  return out;
}

type Item = { id: string; template_key: string; widget_id: string | null };

// sent, skipped 는 이벤트 수다(한 통에 여러 이벤트가 들어갈 수 있다)
async function noticeSite(w: Ws, gate: NonNullable<ReturnType<typeof noticeGate>>, wid: string | null, adItems: Item[], now: Date): Promise<{ sent: number; skipped: number }> {
  const since = new Date(Math.max(gate.since.getTime(), now.getTime() - 31 * DAY)).toISOString();
  const rows = await readAll<ResultEvent>(() => db().from("consent_events").select("id,contact_id,item_id,kind,occurred_at").eq("workspace_id", w.id).in("item_id", adItems.map((i) => i.id))
    // 가져온 이력은 통지하지 않는다. meta 조건은 import_id 열이 생기기 전의 가져오기다
    .is("import_id", null).is("meta->>import_id", null).is("undone_at", null).eq("history_only", false)
    .gte("occurred_at", since), ["id"]);
  if (!rows.length) return { sent: 0, skipped: 0 };
  const done = new Set((await readIn<{ event_id: number }>(rows.map((r) => String(r.id)), (p) => db().from("consent_notices").select("event_id").eq("workspace_id", w.id).eq("kind", "result").in("event_id", p), ["id"])).map((r) => r.event_id));
  // 같은 연락처에는 하루 1통: 24시간 안에 결과 통지를 만든 연락처는 오늘 건너뛴다(기한이 가까우면 보낸다)
  const dayAgo = new Date(now.getTime() - DAY).toISOString();
  const recent = new Set((await readIn<{ contact_id: string }>([...new Set(rows.map((e) => e.contact_id))], (p) => db().from("consent_notices").select("contact_id").eq("workspace_id", w.id).eq("kind", "result").gte("created_at", dayAgo).in("contact_id", p), ["id"])).map((r) => r.contact_id));
  const bundles = bundleDue(rows, done, gate, now, recent);
  if (!bundles.length) return { sent: 0, skipped: 0 };
  const total = bundles.reduce((n, b) => n + b.length, 0);
  const tpl = (await listTemplates(w.id, "mail")).find((x) => x.system && x.system_key === "consent_result");
  if (!tpl) return { sent: 0, skipped: total };
  const cids = bundles.map((b) => b[0].contact_id);
  const ids = await readIn<{ contact_id: string; value: string; bounced_at: string | null }>(cids, (p) => db().from("contact_identities").select("contact_id,value,bounced_at").eq("workspace_id", w.id).eq("kind", "email").in("contact_id", p), ["id"]);
  const names = await readIn<{ id: string; name: string | null }>(cids, (p) => db().from("contacts").select("id,name").eq("workspace_id", w.id).in("id", p), ["id"]);
  if (!process.env.SUPABASE_SECRET_KEY) throw new Error("SUPABASE_SECRET_KEY is required");
  // 항목이 속한 사이트의 이름, 보내는 사람, 꼬리말을 쓴다. 보내는 사람을 연결하지 않은 사이트는 예전처럼 워크스페이스 값이다
  const { site, company } = (await noticeFromSite(w.id, wid)).names;
  const keyOf = new Map(adItems.map((i) => [i.id, i.template_key]));
  const items: (GroupItem & { events: ResultEvent[] })[] = [];
  for (const events of bundles) {
    const contact = events[0].contact_id;
    // 메일 주소가 없는 고객은 이 통지를 보낼 수 없다. 고객 목록의 동의 필터 '재확인 필요'에 나온다(consent-due.ts)
    const email = (ids.find((i) => i.contact_id === contact && !i.bounced_at) ?? ids.find((i) => i.contact_id === contact))?.value;
    if (!email) continue;
    const f = resultMail(tpl, { site, company }, events.map((e) => ({ key: keyOf.get(e.item_id)!, kind: e.kind, on: new Date(e.occurred_at) })));
    items.push({ id: noticeRecipientId(events.map((e) => e.id), process.env.SUPABASE_SECRET_KEY), contact_id: contact, email, name: names.find((n) => n.id === contact)?.name ?? null, subject: f.subject, blocks: f.blocks, events });
  }
  if (!items.length) return { sent: 0, skipped: total };
  // 받는 사람 id 가 이벤트 묶음마다 정해져 있어 같은 묶음을 다시 더해도 한 줄이다(on conflict do nothing). 그룹에 먼저 더하고 기록을 남긴다
  await addGroupRecipients(w.id, { type: "system" }, { kind: "result", subject: items[0].subject ?? "", items, at: now, widgetId: wid }); // 연결이 없어도 사이트를 남긴다: 보낼 때 사이트의 주소 설정을 읽는다
  // 한 통의 이벤트는 한 번에 기록한다. 일부만 남으면 나머지가 다음 실행에 다른 메일로 다시 나간다
  const sent = await rpc<number>("cmd_consent_notice_many", { p_ws: w.id, p_rows: items.flatMap((i) => i.events.map((e) => ({ contact_id: i.contact_id, item_id: e.item_id, event_id: e.id, kind: "result", cycle_key: noticeCycleKey(e.id), email: i.email, recipient_id: i.id }))) });
  return { sent, skipped: total - sent };
}
