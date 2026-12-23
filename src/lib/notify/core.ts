import "server-only";
import { db, must, rpc } from "../db";
import { DEFAULT_LOCALE, t, type Locale } from "../i18n";
import { getAdapter } from "./registry";
import type { Adapter, AdapterRow, DeliveryResult, NotificationPayload, NotificationRow, Target } from "./types";
import { baseUrl } from "@/lib/base-url";
import { effectiveSite, siteSettings, WS_DEFAULT_COLS, type SiteRow } from "@/lib/site-view";

// 의존성 주입: 운영에서는 기본값, 시험에서는 예약과 어댑터를 바꿔 끼운다
export type Deps = {
  now: () => Date;
  schedule: (kind: string, payload: Record<string, unknown>, delaySec: number) => Promise<void>;
  adapter: (kind: string) => Adapter | undefined;
};

export const defaultDeps: Deps = {
  now: () => new Date(),
  schedule: async (kind, payload, delaySec) => {
    await rpc("q_send", { p_queue: "jobs", p_msg: { kind, ...payload }, p_delay: Math.max(0, Math.ceil(delaySec)) });
  },
  adapter: getAdapter,
};

export const BASE_URL = baseUrl;

export type NotifySettings = {
  contact: { delaySec: number; minIntervalSec: number; activeWindowSec: number; channels: string[] };
  operator: { debounceSec: number; viewingWindowSec: number };
};

// 문의가 속한 사이트의 행. 사이트가 없는 옛 문의는 null(워크스페이스 값을 쓴다)
export const SITE_COLS = "id,name,display_name,favicon_url,agent_source,agent_display,agent_avatar,widget_locale,business_hours,notify_operator,notify_contact,mail_from_name,mail_reply_to,allowed_origins,overrides,theme_override,workspace_id";
export type NotifySite = SiteRow & { id: string; allowed_origins?: string[] };
export async function loadSite(widgetId: string | null | undefined): Promise<NotifySite | null> {
  if (!widgetId) return null;
  const w = must(await db().from("widgets").select(SITE_COLS).eq("id", widgetId).maybeSingle()) as (NotifySite & { workspace_id: string }) | null;
  if (!w) return null;
  const ws = must(await db().from("workspaces").select(WS_DEFAULT_COLS).eq("id", w.workspace_id).maybeSingle());
  return effectiveSite(ws as never, w); // 고객 알림, 알림 메일, 멤버 알림 묶음은 합친 값만 쓴다
}

export function readSettings(wsSettings: Record<string, unknown> | null | undefined, site?: SiteRow | null): NotifySettings {
  const settings = siteSettings(wsSettings, site);
  const c = (settings?.contactNotify ?? {}) as Partial<NotifySettings["contact"]>;
  const o = (settings?.operatorNotify ?? {}) as Partial<NotifySettings["operator"]>;
  const n = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : d);
  return {
    contact: {
      delaySec: n(c.delaySec, 180),
      minIntervalSec: n(c.minIntervalSec, 1800),
      activeWindowSec: n(c.activeWindowSec, 45),
      channels: Array.isArray(c.channels) ? c.channels.map(String) : ["email"],
    },
    operator: { debounceSec: n(o.debounceSec, 60), viewingWindowSec: n(o.viewingWindowSec, 45) },
  };
}

export type Workspace = { id: string; slug: string; name: string; settings: Record<string, unknown>; owner_account_id: string | null; plan?: string; plan_override?: unknown; workspace_app_packs?: { pack: string }[]; hide_brand?: boolean; locked_at?: string | null };
export async function loadWorkspace(id: string): Promise<Workspace> {
  return must(await db().from("workspaces").select("id,slug,name,settings,owner_account_id,plan,hide_brand,locked_at,workspace_app_packs(pack)").eq("id", id).single()) as Workspace;
}

// 대화별 묶음 상태(operator_notify_state, contact_notify_state).
// pending_since 가 있으면 예약이 살아 있다. updated_at 을 잡 토큰으로 써서 낡은 잡은 무시한다.
export type StateTable = "operator_notify_state" | "contact_notify_state";
export type NotifyState = { conversation_id: string; pending_since: string | null; last_sent_at: string | null; updated_at: string };

export async function getState(table: StateTable, convId: string) {
  return must(await db().from(table).select("*").eq("conversation_id", convId).maybeSingle()) as NotifyState | null;
}

// 예약이 없을 때만 새로 잡는다. 이미 있으면 null(그 예약에 묶인다)
export async function beginPending(table: StateTable, convId: string, now: Date): Promise<string | null> {
  const iso = now.toISOString();
  const cur = await getState(table, convId);
  if (!cur) {
    const r = await db().from(table).insert({ conversation_id: convId, pending_since: iso, updated_at: iso }).select("updated_at").single();
    if (r.error) return null; // 동시 삽입: 다른 쪽이 잡았다
    return (r.data as { updated_at: string }).updated_at;
  }
  if (cur.pending_since) return null;
  const r = await db().from(table).update({ pending_since: iso, updated_at: iso }).eq("conversation_id", convId).is("pending_since", null).select("updated_at");
  const rows = must(r) as { updated_at: string }[];
  return rows.length ? rows[0].updated_at : null;
}

// 같은 예약을 뒤로 미룬다(새 토큰 발급)
export async function reschedule(table: StateTable, convId: string, now: Date) {
  const r = await db().from(table).update({ updated_at: now.toISOString() }).eq("conversation_id", convId).select("updated_at").single();
  return (must(r) as { updated_at: string }).updated_at;
}

export async function finishPending(table: StateTable, convId: string, now: Date, sent: boolean) {
  const iso = now.toISOString();
  const patch: Record<string, unknown> = { pending_since: null, updated_at: iso };
  if (sent) patch.last_sent_at = iso;
  must(await db().from(table).update(patch).eq("conversation_id", convId).select("conversation_id"));
}

// 알림 기록(같은 묶음, 같은 수신자는 한 번만)
export async function createNotification(input: Omit<NotificationRow, "id"> & { event_id?: number | null }): Promise<{ row: NotificationRow; created: boolean }> {
  const key = input.payload.batch_key ?? null;
  if (key && input.conversation_id) {
    let q = db().from("notifications").select("*").eq("conversation_id", input.conversation_id).eq("audience", input.audience)
      .eq("payload->>batch_key", key).limit(1);
    q = input.recipient_account_id ? q.eq("recipient_account_id", input.recipient_account_id) : q.eq("recipient_contact_id", input.recipient_contact_id!);
    const hit = must(await q) as NotificationRow[];
    if (hit.length) return { row: hit[0], created: false };
  }
  const row = must(await db().from("notifications").insert(input).select("*").single()) as NotificationRow;
  return { row, created: true };
}

export type DeliveryPlan = { adapter: AdapterRow; target: Target; subscriptionId?: string | null };

export async function deliver(n: NotificationRow, plans: DeliveryPlan[], deps: Deps, opts: { test?: boolean } = {}) {
  const results: (DeliveryResult & { adapter: string })[] = [];
  for (const p of plans) {
    const d = must(await db().from("deliveries").insert({
      notification_id: n.id, adapter_id: p.adapter.id, subscription_id: p.subscriptionId ?? null, target: p.target, status: "pending", ...(opts.test ? { test: true } : {}),
    }).select("id").single()) as { id: string };
    const impl = deps.adapter(p.adapter.kind);
    let res: DeliveryResult;
    if (!impl) res = { status: "skipped", error: "adapter_not_registered" };
    else {
      const t = impl.targetSchema.safeParse(p.target);
      res = t.success ? await impl.send(n, p.target, p.adapter.config ?? {}) : { status: "skipped", error: "invalid_target" };
    }
    await db().from("deliveries").update({
      status: res.status, attempts: 1, last_error: res.error ?? null, response_status: res.response_status ?? null, duration_ms: res.duration_ms ?? null, sent_at: res.status === "sent" ? new Date().toISOString() : null,
    }).eq("id", d.id);
    if (res.error === "subscription_gone" && p.subscriptionId) await db().from("subscriptions").update({ enabled: false }).eq("id", p.subscriptionId);
    // disabled_at 은 30일 뒤 파기 기준(마이그레이션 20261129050000). 컬럼이 아직 없어도 구독 끄기는 위에서 끝난다
    if (res.error === "subscription_gone" && p.subscriptionId) await db().from("subscriptions").update({ disabled_at: new Date().toISOString() }).eq("id", p.subscriptionId);
    results.push({ ...res, adapter: p.adapter.kind });
  }
  return results;
}

// siteId: 그 사이트 전용 규칙과 모든 사이트 공통(widget_id null) 규칙만. 다른 사이트 전용은 빠진다
export async function adaptersOf(wsId: string, audience: "operator" | "contact", siteId?: string | null) {
  let q = db().from("channel_adapters").select("*").eq("workspace_id", wsId).eq("audience", audience).eq("enabled", true);
  if (siteId) q = q.or(`widget_id.is.null,widget_id.eq.${siteId}`);
  return must(await q) as AdapterRow[];
}

export const contactLabel = (c: { name: string | null } | null, ids: { kind: string; value: string }[], locale: Locale = DEFAULT_LOCALE) =>
  c?.name || ids.find((i) => i.kind === "email")?.value || ids[0]?.value || t(locale, "notify.contact.unnamed");

export type { NotificationPayload };
