import "server-only";
import { db, must } from "../db";
import { t } from "../i18n";
import type { ConsoleCtx } from "../console-auth";
import { BASE_URL, adaptersOf, deliver, defaultDeps, readSettings, type DeliveryPlan } from "./core";
import { OPERATOR_TYPES, mySubscriptions } from "./subscriptions";
import type { NotificationRow } from "./types";

// 알림 설정 동작 중 콘솔 서버 액션(settings/notifications/actions.ts)과 MCP 도구(mcp/notifications.ts)가 같이 쓰는 부분.
// 권한 검사는 호출하는 쪽이 한다.

export const clampNum = (v: unknown, min: number, max: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : d;
};
export const typesOnly = (keys: string[]) => OPERATOR_TYPES.map((x) => x.key).filter((k) => keys.includes(k));

export type RuleInput = { delaySec?: unknown; minIntervalSec?: unknown; activeWindowSec?: unknown; channels?: string[]; debounceSec?: unknown };
// 규칙 저장: 안 준 값은 지금 값을 유지한다. 채널은 준 값만 반영(없으면 지금 값 유지가 아니라 콘솔처럼 체크된 것만 남김 - 호출 쪽이 채워서 준다)
export async function saveRuleSettings(ctx: ConsoleCtx, i: RuleInput) {
  const cur = readSettings(ctx.workspace.settings);
  const settings = {
    ...ctx.workspace.settings,
    contactNotify: {
      delaySec: clampNum(i.delaySec, 0, 86400, cur.contact.delaySec),
      minIntervalSec: clampNum(i.minIntervalSec, 0, 86400, cur.contact.minIntervalSec),
      activeWindowSec: clampNum(i.activeWindowSec, 15, 600, cur.contact.activeWindowSec),
      channels: ["email", "sms"].filter((c) => (i.channels ?? cur.contact.channels).includes(c)),
    },
    operatorNotify: { debounceSec: clampNum(i.debounceSec, 0, 3600, cur.operator.debounceSec), viewingWindowSec: cur.operator.viewingWindowSec },
  };
  must(await db().from("workspaces").update({ settings }).eq("id", ctx.workspace.id).select("id"));
}

export const isHttpsUrl = (url: string) => { try { if (!/^https:\/\//.test(url)) return false; new URL(url); return true; } catch { return false; } };

// 내 이메일 구독 저장(계정 이메일로 간다). 이메일 채널이 없으면 false
export async function saveMyEmailSubscription(ctx: ConsoleCtx, types: string[], enabled: boolean) {
  const email = ctx.account.email;
  const adapter = (await adaptersOf(ctx.workspace.id, "operator")).find((a) => a.kind === "email");
  const all = must(await db().from("channel_adapters").select("id").eq("workspace_id", ctx.workspace.id).eq("kind", "email").eq("audience", "operator").limit(1)) as { id: string }[];
  const adapterId = adapter?.id ?? all[0]?.id;
  if (!adapterId) return false;
  const mine = (await mySubscriptions(ctx.workspace.id, ctx.account.id)).find((s) => s.adapter_id === adapterId);
  const row = { target: { email }, notification_types: typesOnly(types), enabled };
  if (mine) must(await db().from("subscriptions").update(row).eq("id", mine.id).select("id"));
  else must(await db().from("subscriptions").insert({ ...row, workspace_id: ctx.workspace.id, adapter_id: adapterId, account_id: ctx.account.id }).select("id"));
  return true;
}

// 내 구독 전부로 시험 알림. 켜진 구독이 없으면 null
export async function sendMyTest(ctx: ConsoleCtx) {
  const subs = (await mySubscriptions(ctx.workspace.id, ctx.account.id)).filter((s) => s.enabled);
  const adapters = await adaptersOf(ctx.workspace.id, "operator");
  const plans: DeliveryPlan[] = subs.map((s) => ({ adapter: adapters.find((a) => a.id === s.adapter_id)!, target: s.target, subscriptionId: s.id })).filter((p) => !!p.adapter)
    .map((p) => (p.adapter.kind === "email" ? { ...p, target: { ...p.target, email: ctx.account.email } } : p));
  if (!plans.length) return null;
  const n = must(await db().from("notifications").insert({
    workspace_id: ctx.workspace.id, type: "test", audience: "operator", recipient_account_id: ctx.account.id,
    payload: { workspace_name: ctx.workspace.name, title: t(ctx.locale, "settings.notifications.testTitle"), lines: [t(ctx.locale, "settings.notifications.testBody")], url: `${BASE_URL()}/console/${ctx.workspace.slug}/settings/notifications` },
  }).select("*").single()) as NotificationRow;
  return deliver(n, plans, defaultDeps);
}
