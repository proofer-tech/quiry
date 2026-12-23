import "server-only";
import { db, must, rpc } from "../db";
import { accountLocale } from "../locale";
import { contactScope, convScope, isLocked, lockedMessage } from "../console-data";
import { canSite, Forbidden } from "../site-scope";
import { logProcessing, type ProcessingAction } from "../processing-log";
import { t as tr } from "../i18n";
import type { ConsoleCtx } from "../console-auth";
import type { createMcpHandler } from "mcp-handler";

export type Srv = Parameters<Parameters<typeof createMcpHandler>[0]>[0];

// MCP 도구 공통 검사. 토큰 소유 계정을 콘솔 ctx 로 바꿔 콘솔의 사이트 범위(canSite), 문의 범위(convScope), 고객 범위(contactScope)를 그대로 쓴다.
// 도구마다: requireKey(권한 키) -> convFor/contactInScope(범위) -> 쓰기면 logProcessingMcp/auditMcp 순서로 부른다.

// 도구 설명을 읽는 쪽은 LLM 이라 영어로 고정한다
export const T = (k: string, v?: Record<string, string>) => tr("en", k, v);

// tokenId 는 요청한 토큰(OAuth 면 oauth_tokens.id), apiTokenId 와 apiTokenName 은 권한을 쥔 API 토큰(보낸 메시지에 남긴다)
export type Tok = { tokenId: string; apiTokenId: string; apiTokenName: string; workspaceId: string; accountId: string; keys: Set<string> };

export const json = (v: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(v, null, 2) }] });
export const err = (text: string) => ({ isError: true, content: [{ type: "text" as const, text }] });
export const denied = (k: string) => err(T("mcp.error.permissionDenied", { permission: k }));
export const notFound = (msg?: string) => err(msg ?? T("mcp.error.notFound"));

export function tokOf(ctx: unknown): Tok {
  const info = (ctx as { http?: { authInfo?: { extra?: { tok?: Tok } } } })?.http?.authInfo?.extra?.tok;
  if (!info) throw new Error("unauthorized");
  return info;
}

// 키 확인: 없으면 거부 응답(도구가 그대로 return), 있으면 null
export const requireKey = (t: Tok, key: string) => (t.keys.has(key) ? null : denied(key));
// 키 중 하나라도 있으면 통과(문의 보기: all 또는 assigned)
export const requireAnyKey = (t: Tok, keys: string[]) => (keys.some((k) => t.keys.has(k)) ? null : denied(keys[0]));

// 토큰 소유 계정의 콘솔 ctx. permissions 는 토큰이 실제로 쥔 키(동의한 키와 현재 권한의 교집합)라 콘솔보다 넓어지지 않는다.
const ctxCache = new WeakMap<Tok, Promise<ConsoleCtx>>();
export function mcpCtx(t: Tok): Promise<ConsoleCtx> {
  let p = ctxCache.get(t);
  if (!p) {
    p = (async () => {
      const [ws, acc] = await Promise.all([
        db().from("workspaces").select("id,slug,name,theme,settings,owner_account_id,deleted_at,locked_at,contact_locked_at,plan,hide_brand,workspace_app_packs(pack)").eq("id", t.workspaceId).maybeSingle(),
        db().from("accounts").select("id,email,name,avatar_url,avatar_animal,avatar_color,locale").eq("id", t.accountId).maybeSingle(),
      ]);
      const workspace = must(ws) as ConsoleCtx["workspace"] | null;
      const account = must(acc) as ConsoleCtx["account"] | null;
      if (!workspace || !account) throw new Error("unauthorized");
      if (workspace.contact_locked_at && !workspace.locked_at) workspace.locked_at = workspace.contact_locked_at; // 연락처 1,000명 초과 잠금도 같은 값으로 막는다
      return { account, locale: accountLocale(account.locale), workspace, permissions: t.keys, isOwner: workspace.owner_account_id === t.accountId, can: (k: string) => t.keys.has(k) };
    })();
    ctxCache.set(t, p);
  }
  return p;
}

// 사이트 범위 확인. 콘솔의 assertCanSite 와 같은 판정(키는 토큰이 쥔 것만 본다)
export async function canSiteMcp(t: Tok, key: string, siteId: string | null) {
  if (!t.keys.has(key)) return false;
  return canSite(await mcpCtx(t), key, siteId);
}

// 문의 한 건: 같은 워크스페이스, 사이트 범위, 담당 범위(read.assigned 만 있으면 내 담당만) 안에 있어야 한다. 밖이면 null(없는 문의와 같다)
export async function convInScope(t: Tok, id: string, cols = "*") {
  const scope = await convScope(await mcpCtx(t));
  const c = must(await scope.apply(db().from("conversations").select(cols === "*" || cols.includes("contact_id") ? cols : `${cols},contact_id`)).eq("id", id).eq("workspace_id", t.workspaceId).maybeSingle()) as Record<string, unknown> | null;
  if (c) await assertOpen(t, c.contact_id as string); // 잠긴 고객의 문의는 사람이 팝업에 막히는 자리에서 오류로 멈춘다
  // 크레딧이 모자라 받아만 둔 대화(locked_at)도 같다. 열람과 답장은 충전이나 월 지급 뒤에 열린다
  if (c && (await db().from("conversations").select("locked_at").eq("id", id).maybeSingle()).data?.locked_at) throw new Error("credit_locked: credits_needed");
  return c;
}

// Free 한도로 잠긴 고객이면 던진다(MCP SDK 가 isError 응답으로 바꾼다). 문구는 사람 팝업과 같은 키 묶음
export async function assertOpen(t: Tok, ...contactIds: string[]) {
  for (const id of contactIds) if (await isLocked(id)) throw new Error(await lockedMessage(t.workspaceId));
}

// 문의 목록 조회에 범위를 거는 객체(콘솔 listConversations 와 같다): (await convScopeOf(t)).apply(query)
export async function convScopeOf(t: Tok) { return convScope(await mcpCtx(t)); }

// 문의를 바꾸는 일: 범위 안 문의를 찾고 그 문의의 사이트에서 키를 판정한다. 통과하면 문의 행, 아니면 도구가 return 할 응답
export async function convForWrite(t: Tok, id: string, key: string) {
  const c = await convInScope(t, id, "id,widget_id,contact_id");
  if (!c) return { res: notFound() };
  if (!(await canSiteMcp(t, key, c.widget_id as string | null))) return { res: denied(key) };
  return { conv: c };
}

// 모두 종료처럼 여러 대화를 한 번에 바꾸는 일: 대화마다 단건과 같은 범위와 키 판정(convForWrite)을 하고, 통과하지 못한 대화는 건드리지 않고 skipped 에 담는다
export async function setStatusMany(t: Tok, ids: string[], apply: (id: string) => Promise<unknown>) {
  const updated: string[] = [], skipped: string[] = [];
  for (const id of new Set(ids)) {
    if ((await convForWrite(t, id, "conversation.status")).res) { skipped.push(id); continue; }
    await apply(id); updated.push(id);
  }
  return { updated, skipped };
}

// 고객 범위(콘솔 contactScope): null 이면 전체, 아니면 허용된 고객 id 집합
export async function contactScopeOf(t: Tok) { return contactScope(await mcpCtx(t)); }
export async function contactInScope(t: Tok, ...ids: string[]) {
  const cs = await contactScopeOf(t);
  return !cs || ids.some((i) => cs.has(i));
}

// 처리 기록과 이벤트(쓰기 경로용). 행위자는 토큰 소유 계정이고 meta 에 via: mcp 와 토큰 id 를 붙여 콘솔 기록과 구분한다.
export async function logProcessingMcp(t: Tok, action: ProcessingAction, target?: { type: string; id: string }, meta: Record<string, unknown> = {}) {
  await logProcessing(await mcpCtx(t), action, target, { ...meta, via: "mcp", token_id: t.tokenId });
}
// settings 의 audit 과 같은 emit_event 호출이다. settings 는 next 런타임(revalidatePath)을 끌고 와서 MCP 에서는 직접 부른다.
// 권한 부여와 변경 이벤트는 audit 처럼 처리 기록(permission, 3년 보관)에도 남긴다.
export async function auditMcp(t: Tok, type: string, aggType: string, aggId: string, payload: Record<string, unknown> = {}) {
  await rpc("emit_event", {
    p_ws: t.workspaceId, p_type: type, p_agg_type: aggType, p_agg_id: aggId,
    p_actor: { type: "operator", id: t.accountId }, p_payload: { ...payload, visibility: "internal", via: "mcp", token_id: t.tokenId },
  });
  if (/^(member\.(groups_assigned|removed|suspended|reactivated|invited)|permission_group\.)/.test(type)) await logProcessingMcp(t, `permission.${type}`, { type: aggType, id: aggId }, payload);
}

// 잠긴 워크스페이스(Free 1개만 남김)의 토큰은 내보내기 도구만 된다. 나머지는 workspace_locked 로 거절한다. MCP 서버를 만든 직후 한 번 부른다.
// 동의 도구는 연락처 초과 잠금에서도 되고, 자기 안에서 진짜 잠금(locked_at)만 막는다(consent.ts)
const LOCKED_OK = new Set(["export_workspace", "export_contacts_csv", "delete_contact", "get_consent_status", "record_consent", "lead_get_consent_status", "lead_record_consent"]);
export function guardLocked(server: Srv) {
  const orig = server.registerTool.bind(server) as (...a: unknown[]) => unknown;
  (server as unknown as { registerTool: unknown }).registerTool = (name: string, cfg: unknown, cb: (...a: unknown[]) => Promise<unknown>) =>
    orig(name, cfg, async (...args: unknown[]) => {
      if (!LOCKED_OK.has(name) && (await mcpCtx(tokOf(args[args.length - 1]))).workspace.locked_at) return err(T("mcp.error.workspaceLocked"));
      return cb(...args);
    });
}

export { Forbidden };

// 고객 서비스(lead) 도구 묶음: 기존 도구 이름은 그대로 두고 같은 도구를 lead_ 접두 이름으로도 등록한다(기존 연결 유지).
export function leadAlias(server: Srv): Srv {
  const reg = server.registerTool.bind(server) as (...a: unknown[]) => unknown;
  return { registerTool: (name: string, ...rest: unknown[]) => { reg(name, ...rest); return reg(`lead_${name}`, ...rest); } } as unknown as Srv;
}
