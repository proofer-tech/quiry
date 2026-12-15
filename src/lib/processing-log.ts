import "server-only";
import { db, must } from "./db";
import { RETENTION } from "./legal";
import type { ConsoleCtx } from "./console-auth";

// 개인정보취급자(멤버와 회사 직원)의 처리 기록. 누가, 언제, 어느 워크스페이스에서, 무엇을 했는지 남긴다.
// kind: processing(고객 정보 처리) 는 2년, permission(권한 부여와 변경) 은 3년. 기간은 legal.ts 의 RETENTION.
export type ProcessingAction = "contact.view" | "contact.edit" | "contact.merge" | "contact.export" | "contact.delete" | "consent.view" | "consent.export" | `permission.${string}`;

export async function logProcessing(
  ctx: Pick<ConsoleCtx, "account" | "workspace">, action: ProcessingAction, target?: { type: string; id: string }, meta: Record<string, unknown> = {},
) {
  const permission = action.startsWith("permission.");
  const days = permission ? RETENTION.permissionLogDays : RETENTION.processingLogDays;
  // ponytail: 열람마다 한 줄. 양이 늘면 같은 사람과 같은 고객은 몇 분 단위로 묶는다.
  must(await db().from("processing_log").insert({
    workspace_id: ctx.workspace.id, account_id: ctx.account.id, actor_email: ctx.account.email, action,
    target_type: target?.type ?? null, target_id: target?.id ?? null, meta,
    kind: permission ? "permission" : "processing", expires_at: new Date(Date.now() + days * 86400_000).toISOString(),
  }).select("id").single());
}

// 열람 기록 규칙: 같은 사람이 같은 고객의 같은 행위를 CONSENT_VIEW_WINDOW_MIN 분 안에 다시 열면 새로 쌓지 않는다(새로고침 폭주 방지).
// 내려받기(consent.export)는 윈도 없이 매번 남긴다. 이 테이블은 추가만 되고 보관 기간이 지나야 파기 크론이 지운다.
export const CONSENT_VIEW_WINDOW_MIN = 10;
export async function logConsentView(ctx: Pick<ConsoleCtx, "account" | "workspace">, contactId: string, meta: Record<string, unknown> = {}) {
  const since = new Date(Date.now() - CONSENT_VIEW_WINDOW_MIN * 60_000).toISOString();
  const r = await db().from("processing_log").select("id", { count: "exact", head: true })
    .eq("workspace_id", ctx.workspace.id).eq("account_id", ctx.account.id).eq("action", "consent.view").eq("target_id", contactId).gte("created_at", since);
  if (r.error) throw new Error(r.error.message);
  if ((r.count ?? 0) > 0) return false;
  await logProcessing(ctx, "consent.view", { type: "contact", id: contactId }, meta);
  return true;
}

// 파기 크론(privacy.ts runPurge)이 부르는 함수: 보관 기간이 지난 줄을 지운다
export async function purgeProcessingLog() {
  const r = must(await db().from("processing_log").delete().lt("expires_at", new Date().toISOString()).select("id")) as unknown[];
  return r.length;
}
