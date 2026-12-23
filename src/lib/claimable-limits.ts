import "server-only";
import { db, must } from "./db";
import { CLAIMABLE } from "./claimable-config";
import { deleteWorkspaceData } from "./privacy";

// 임시 워크스페이스(tmp-, 연결 전)의 기한과 한도. tmp- 가 아닌 워크스페이스는 DB 를 읽지 않고 "none" 이다.
// open: 기한 안, expired: 기한이 지났거나 정리 대상, none: 임시가 아니거나 이미 연결됨
export const isTmpSlug = (slug: string) => slug.startsWith("tmp-");
type WsRef = { id: string; slug: string };

export async function claimableState(ws: WsRef): Promise<"open" | "expired" | "none"> {
  if (!isTmpSlug(ws.slug)) return "none";
  const r = must(await db().from("claimables").select("expires_at,claimed_at,retired_at").eq("workspace_id", ws.id).order("created_at", { ascending: false }).limit(1).maybeSingle()) as { expires_at: string; claimed_at: string | null; retired_at: string | null } | null;
  if (!r || r.claimed_at) return "none";
  return r.retired_at || Date.parse(r.expires_at) <= Date.now() ? "expired" : "open";
}

const countOf = async (table: string, wsId: string) => (await db().from(table).select("id", { count: "exact", head: true }).eq("workspace_id", wsId)).count ?? 0;
const over = async (ws: WsRef, table: string, max: number) => (await claimableState(ws)) === "open" && (await countOf(table, ws.id)) >= max;
export const conversationLimitReached = (ws: WsRef) => over(ws, "conversations", CLAIMABLE.limits.newConversations);
export const formResponseLimitReached = (ws: WsRef) => over(ws, "form_responses", CLAIMABLE.limits.formResponses);
export const siteLimitReached = (ws: WsRef) => over(ws, "widgets", CLAIMABLE.limits.sites);

/** 새 문의가 들어온 임시 워크스페이스에 자동 응답 한 줄을 남긴다. 임시가 아니면 아무것도 하지 않는다 */
export async function autoReplyIfClaimable(ws: WsRef, device: string, conversation: string, text: (key: string) => string, bot: (args: { p_device: string; p_conversation: string; p_body: string; p_attachments: unknown[] }) => Promise<unknown>) {
  if ((await claimableState(ws)) !== "open") return;
  await bot({ p_device: device, p_conversation: conversation, p_body: text(CLAIMABLE.autoReplyKey), p_attachments: [] });
}

/** 기한이 지난 연결 전 임시의 워크스페이스(문의, 응답, 사이트)를 지우고 연결 기록은 남긴다. 기존 purge cron 이 부른다. 한 번에 50개까지 */
export async function purgeExpiredClaimables(): Promise<number> {
  const rows = must(await db().from("claimables").select("id,workspace_id").is("claimed_at", null).is("purged_at", null).not("workspace_id", "is", null).lt("expires_at", new Date().toISOString()).limit(50)) as { id: string; workspace_id: string }[];
  let n = 0;
  for (const r of rows) {
    await deleteWorkspaceData(r.workspace_id, null);
    must(await db().from("claimables").update({ purged_at: new Date().toISOString(), retired_at: new Date().toISOString() }).eq("id", r.id));
    n++;
  }
  return n;
}
