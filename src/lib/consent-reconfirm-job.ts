import "server-only";
import { db, must, rpc } from "./db";
import { loadPlanTable } from "./plan-load";
import { randomId } from "./link-data";
import { addGroupRecipients, noticeFromItem, resolveContacts, sendEnabled } from "./send-data";
import { runReconfirm, type Deps, type Ws } from "./consent-reconfirm";
import type { Block } from "./send-blocks";

// 일일 작업: 동의 2년 도래 고객에게 재확인 안내를 보낸다(그룹 발송 reconfirm, 월 단위). 대상 판정은 consent-reconfirm.ts.
// ponytail: 워크스페이스를 전부 읽는다. 수백 곳을 넘으면 term.reconfirm.on 인 곳만 SQL 로 거른다.
export const reconfirmDeps: Deps = {
  workspaces: async () => { await loadPlanTable(); return must(await db().from("workspaces").select("id,name,plan,plan_override,settings,workspace_app_packs(pack)")) as Ws[]; },
  sendOn: sendEnabled,
  candidates: async (ws) => {
    const items = must(await db().from("consent_items").select("id").eq("workspace_id", ws).eq("template_key", "marketing_email")) as { id: string }[];
    if (!items.length) return [];
    const cs = must(await db().from("consents").select("contact_id,item_id,event_id").eq("workspace_id", ws).eq("status", "granted").in("item_id", items.map((i) => i.id)).not("event_id", "is", null)) as { contact_id: string; item_id: string; event_id: number }[];
    const at = new Map<number, string>();
    for (let i = 0; i < cs.length; i += 200) for (const e of must(await db().from("consent_events").select("id,occurred_at").in("id", cs.slice(i, i + 200).map((c) => c.event_id)).is("undone_at", null).eq("history_only", false)) as { id: number; occurred_at: string }[]) at.set(e.id, e.occurred_at);
    return cs.flatMap((c) => (at.has(c.event_id) ? [{ contact_id: c.contact_id, item_id: c.item_id, event_id: c.event_id, granted_at: new Date(at.get(c.event_id)!) }] : []));
  },
  done: async (ws) => new Set((must(await db().from("consent_notices").select("contact_id,item_id,cycle_key").eq("workspace_id", ws).eq("kind", "reconfirm")) as { contact_id: string; item_id: string; cycle_key: string }[]).map((n) => `${n.contact_id}:${n.item_id}:${n.cycle_key}`)),
  targets: async (ws, ids) => (await resolveContacts(ws, ids)).flatMap((p) => (p.contact_id ? [{ contact_id: p.contact_id, email: p.email, name: p.name }] : [])),
  template: async () => {
    const t = must(await db().from("send_templates").select("subject,blocks").eq("system", true).eq("system_key", "consent_reconfirm").maybeSingle()) as { subject: string; blocks: Block[] } | null;
    return t;
  },
  site: async (ws, itemId) => { const f = await noticeFromItem(ws, itemId); return f.widgetId ? { widgetId: f.widgetId, ...(f.linked ? { site: f.site, company: f.footer.company } : {}) } : null; },
  send: async (ws, items, subject, widgetId) => { await addGroupRecipients(ws, { type: "system" }, { kind: "reconfirm", subject, items, widgetId }); },
  record: async (ws, n) => {
    try { await rpc("cmd_consent_notice", { p_ws: ws, p_actor: null, p_action: "record", p_args: { ...n, kind: "reconfirm" } }); return "ok"; }
    catch (e) { if ((e as { code?: string }).code === "23505") return "dup"; throw e; }
  },
};
export const reconfirmDaily = (now = new Date()) => runReconfirm(reconfirmDeps, now, undefined, () => randomId(20));
