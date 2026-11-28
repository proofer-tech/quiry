import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db, must, rpc } from "./db";

// 운영자 콘솔 공통 인증 규격(모든 콘솔 화면, 서버 액션, 콘솔 API 가 이것만 쓴다)
//   const ctx = await requireAccount("proofer");          // 로그인 안 했으면 /login 으로
//   if (!ctx.can("conversation.reply")) ...                // 권한 키(permissions 테이블)
//   await requirePermission(ctx, "member.invite");        // 없으면 403 화면
// 역할은 없다. ctx.permissions 는 계정에 할당된 권한 그룹들의 합집합이고, 워크스페이스 소유자는 전부를 가진다.

export type ConsoleCtx = {
  account: { id: string; email: string; name: string | null; avatar_url: string | null };
  workspace: { id: string; slug: string; name: string; theme: Record<string, unknown>; settings: Record<string, unknown>; owner_account_id: string | null };
  permissions: Set<string>;
  isOwner: boolean;
  can: (key: string) => boolean;
};

export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => { try { list.forEach(({ name, value, options }) => store.set(name, value, options)); } catch { /* 서버 컴포넌트에서는 쓰기 불가 */ } },
    },
  });
}

export async function currentUser() {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  if (!data.user || data.user.is_anonymous) return null;
  return data.user;
}

export async function requireAccount(wsSlug: string, next?: string): Promise<ConsoleCtx> {
  const user = await currentUser();
  if (!user) redirect(`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  const email = (user.email ?? "").toLowerCase();
  const meta = (user.user_metadata ?? {}) as { full_name?: string; name?: string; avatar_url?: string };
  must(await db().from("accounts").upsert({
    id: user.id, email, name: meta.full_name ?? meta.name ?? null, avatar_url: meta.avatar_url ?? null,
  }, { onConflict: "id", ignoreDuplicates: false }).select("id").single());

  const ws = must(await db().from("workspaces").select("id,slug,name,theme,settings,owner_account_id").eq("slug", wsSlug).maybeSingle()) as ConsoleCtx["workspace"] | null;
  if (!ws) redirect("/console");

  // 첫 소유자 지정: 소유자가 비어 있고 OWNER_EMAIL 과 같으면
  if (!ws.owner_account_id && email && email === (process.env.OWNER_EMAIL ?? "").toLowerCase()) {
    await db().from("workspaces").update({ owner_account_id: user.id }).eq("id", ws.id);
    await db().from("memberships").upsert({ workspace_id: ws.id, account_id: user.id, status: "active" }, { onConflict: "workspace_id,account_id" });
    ws.owner_account_id = user.id;
  }

  const member = must(await db().from("memberships").select("status").eq("workspace_id", ws.id).eq("account_id", user.id).maybeSingle()) as { status: string } | null;
  const isOwner = ws.owner_account_id === user.id;
  if (!isOwner && member?.status !== "active") redirect("/console?denied=1");

  const keys = await rpc<string[] | { account_permissions: string }[]>("account_permissions", { p_account: user.id, p_ws: ws.id });
  const permissions = new Set((keys as unknown[]).map((k) => (typeof k === "string" ? k : (k as { account_permissions: string }).account_permissions)));
  const account = must(await db().from("accounts").select("id,email,name,avatar_url").eq("id", user.id).single()) as ConsoleCtx["account"];
  return { account, workspace: ws, permissions, isOwner, can: (k) => isOwner || permissions.has(k) };
}

export async function requirePermission(ctx: ConsoleCtx, key: string) {
  if (!ctx.can(key)) redirect(`/console/${ctx.workspace.slug}?forbidden=${encodeURIComponent(key)}`);
}

// 콘솔 API 라우트용: 리다이렉트 대신 예외
export class Forbidden extends Error { constructor(public key: string) { super(`forbidden:${key}`); } }
export function assertCan(ctx: ConsoleCtx, key: string) { if (!ctx.can(key)) throw new Forbidden(key); }
