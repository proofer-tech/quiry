import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { cookieDomain } from "./cookie-domain";
import { redirect } from "next/navigation";
import { db, must, rpc } from "./db";
import { noteWho } from "./access-log";
import { initialProfile } from "./avatar";
import { signAvatar } from "./avatar-sign";
import { accountLocale } from "./locale";
import { recordSignupConsent } from "./legal-data";
import type { Locale } from "./i18n";
import { Forbidden } from "./site-scope";
import { AuthUnavailable, resolveUser } from "./auth-user";
import { serverAuthClient } from "./proxy-session";

export { Forbidden, canSite, assertCanSite, accountSiteIds } from "./site-scope"; // 사이트 범위 판정은 site-scope.ts

// 운영자 콘솔 공통 인증 규격(모든 콘솔 화면, 서버 액션, 콘솔 API 가 이것만 쓴다)
//   const ctx = await requireAccount("proofer");          // 로그인 안 했으면 /login 으로
//   if (!ctx.can("conversation.reply")) ...                // 권한 키(permissions 테이블)
//   await requirePermission(ctx, "member.invite");        // 없으면 403 화면
// 역할은 없다. ctx.permissions 는 계정에 할당된 권한 그룹들의 합집합이고, 워크스페이스 소유자는 전부를 가진다.

import { lockBlocks } from "./lock-gate";
import { loadPlanTable } from "./plan-load";
export type Account = { id: string; email: string; name: string | null; avatar_url: string | null; avatar_animal: string | null; avatar_color: string | null; locale: string };
export const ACCOUNT_COLS = "id,email,name,avatar_url,avatar_animal,avatar_color,locale";

export type ConsoleCtx = {
  account: Account;
  /** 콘솔 화면 언어(accounts.locale). 화면 문구는 t(ctx.locale, key) 로만 읽는다 */
  locale: Locale;
  workspace: { id: string; slug: string; name: string; plan_override?: unknown; theme: Record<string, unknown>; settings: Record<string, unknown>; owner_account_id: string | null; deleted_at: string | null; locked_at?: string | null; contact_locked_at?: string | null; keep_required_at?: string | null; plan?: string; hide_brand?: boolean };
  permissions: Set<string>;
  isOwner: boolean;
  can: (key: string) => boolean;
};

export async function supabaseServer() {
  const store = await cookies();
  const domain = cookieDomain((await headers()).get("host"));
  return serverAuthClient(store, domain);
}

// React cache: 한 요청에서 레이아웃과 화면이 함께 불러도 getUser 는 한 번
export const currentUser = cache(async () => {
  const sb = await supabaseServer();
  return resolveUser(() => sb.auth.getUser(), async (id) => {
    const a = must(await db().from("accounts").select("deleted_at").eq("id", id).maybeSingle()) as { deleted_at: string | null } | null;
    return !!a?.deleted_at; // 탈퇴 예약 계정은 로그인하지 않은 것으로 본다
  });
});

// 로그인한 계정에 저장된 언어. 로그인하지 않았거나 계정 행이 없으면 null
export const savedLocale = cache(async (): Promise<Locale | null> => {
  const u = await currentUser().catch(() => null);
  if (!u) return null;
  const { data } = await db().from("accounts").select("locale").eq("id", u.id).maybeSingle();
  return data ? accountLocale(data.locale) : null;
});

// 로그인 계정의 accounts 행을 보장한다. 이름과 사진은 처음 만들 때만 채우고, 그 뒤에는 사용자가 바꾼 값을 지키며 이메일만 로그인 계정과 맞춘다.
export async function ensureAccount(user: { id: string; email?: string | null; user_metadata?: unknown }): Promise<Account> {
  const email = (user.email ?? "").toLowerCase();
  let account = must(await db().from("accounts").select(ACCOUNT_COLS).eq("id", user.id).maybeSingle()) as Account | null;
  if (!account) {
    await db().from("accounts").upsert({ id: user.id, email, ...initialProfile((user.user_metadata ?? {}) as { full_name?: string; name?: string; avatar_url?: string }) },
      { onConflict: "id", ignoreDuplicates: true });
    account = must(await db().from("accounts").select(ACCOUNT_COLS).eq("id", user.id).single()) as Account;
    await recordSignupConsent(user.id); // 가입 때 이용약관과 처리위탁 약관 판을 기록(초안 상태면 건너뜀)
  } else if (email && account.email !== email) {
    must(await db().from("accounts").update({ email }).eq("id", user.id).select("id"));
    account = { ...account, email };
  }
  return account;
}

// allowLocked: 소유 Free 가 2개 이상일 때 잠긴 워크스페이스는 내보내기만 된다. 그 화면과 내보내기 경로만 true 로 부르고, 나머지는 콘솔 첫 화면(잠금 안내)으로 보낸다.
// allowOverLimit: Free 연락처가 1,000명을 넘어 잠긴 워크스페이스(contact_locked_at)는 이 값이 true 인 경로만 열린다: 잠금 안내 화면, 내보내기, 연락처 지우기.
// 이 잠금은 workspace.locked_at 에 합쳐 읽으므로 콘솔의 쓰기 경로가 모두 같은 값으로 막힌다. 위젯과 폼 제출은 DB 의 locked_at 만 보므로 계속 받는다.
export async function requireAccount(wsSlug: string, next?: string, opts: { allowLocked?: boolean; allowOverLimit?: boolean } = {}): Promise<ConsoleCtx> {
  const user = await currentUser();
  if (!user) redirect(`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  const email = (user.email ?? "").toLowerCase();
  let account = await ensureAccount(user);

  await loadPlanTable(); // 화면의 플랜 판정(hasFeature, planLimit)이 쓰는 표
  const ws = must(await db().from("workspaces").select("*,workspace_app_packs(pack)").eq("slug", wsSlug).maybeSingle()) as ConsoleCtx["workspace"] | null;
  if (!ws) redirect("/console");

  // 첫 소유자 지정: 소유자가 비어 있고 OWNER_EMAIL 과 같으면
  if (!ws.owner_account_id && email && email === (process.env.OWNER_EMAIL ?? "").toLowerCase()) {
    await db().from("workspaces").update({ owner_account_id: user.id }).eq("id", ws.id);
    await db().from("memberships").upsert({ workspace_id: ws.id, account_id: user.id, status: "active" }, { onConflict: "workspace_id,account_id" });
    ws.owner_account_id = user.id;
  }

  let member = must(await db().from("memberships").select("status").eq("workspace_id", ws.id).eq("account_id", user.id).maybeSingle()) as { status: string } | null;
  const isOwner = ws.owner_account_id === user.id;
  if (!isOwner && !member && email) member = await acceptInvitation(ws.id, user.id, email);
  if (!isOwner && member?.status !== "active") redirect("/console/forbidden");

  if (lockBlocks(ws, opts)) redirect(`/console/${ws.slug}/inbox`);
  if (isOwner && ws.keep_required_at) redirect("/console"); // 소유 Free 가 2개 이상: 남길 1개를 고르기 전에는 들어가지 못한다(콘솔 첫 화면이 고르기 화면)

  const keys = await rpc<string[] | { account_permissions: string }[]>("account_permissions", { p_account: user.id, p_ws: ws.id });
  const permissions = new Set((keys as unknown[]).map((k) => (typeof k === "string" ? k : (k as { account_permissions: string }).account_permissions)));
  account = await signAvatar(account);
  noteWho({ accountId: user.id, workspaceId: ws.id });
  return { account, locale: accountLocale(account.locale), workspace: ws, permissions, isOwner, can: (k) => isOwner || permissions.has(k) };
}

// 초대 수락: 같은 이메일로 온 유효한 초대가 있으면 구성원과 권한 그룹을 만든다(정지된 구성원은 되살리지 않는다)
async function acceptInvitation(wsId: string, accountId: string, email: string): Promise<{ status: string } | null> {
  const inv = must(await db().from("invitations").select("id,group_ids,invited_by").eq("workspace_id", wsId).eq("email", email.toLowerCase())
    .is("accepted_at", null).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(1).maybeSingle()) as
    { id: string; group_ids: string[]; invited_by: string | null } | null;
  if (!inv) return null;
  // 레이아웃과 화면이 동시에 부를 수 있어 멱등으로 처리
  await db().from("memberships").upsert({ workspace_id: wsId, account_id: accountId, status: "active" }, { onConflict: "workspace_id,account_id", ignoreDuplicates: true });
  const groups = must(await db().from("permission_groups").select("id").eq("workspace_id", wsId).in("id", inv.group_ids.length ? inv.group_ids : ["00000000-0000-0000-0000-000000000000"])) as { id: string }[];
  if (groups.length) await db().from("membership_groups").upsert(groups.map((g) => ({ workspace_id: wsId, account_id: accountId, group_id: g.id })), { onConflict: "workspace_id,account_id,group_id", ignoreDuplicates: true });
  const acc = must(await db().from("invitations").update({ accepted_at: new Date().toISOString() }).eq("id", inv.id).is("accepted_at", null).select("id")) as { id: string }[];
  if (acc.length) await rpc("emit_event", {
    p_ws: wsId, p_type: "member.joined", p_agg_type: "account", p_agg_id: accountId,
    p_actor: { type: "operator", id: accountId }, p_payload: { invitation_id: inv.id, group_ids: groups.map((g) => g.id), visibility: "internal" },
  });
  return { status: "active" };
}

export async function requirePermission(ctx: ConsoleCtx, key: string) {
  if (!ctx.can(key)) redirect("/console/forbidden");
}

// 콘솔 API 라우트용: 리다이렉트 대신 예외
export function assertCan(ctx: ConsoleCtx, key: string) { if (!ctx.can(key)) throw new Forbidden(key); }
