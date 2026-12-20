"use server";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { LINK_HOST } from "@/lib/base-url";
import { linkPrefill } from "@/lib/link-utm";
import { currentUser, ensureAccount } from "@/lib/console-auth";
import { createFreeWorkspace, type StartError } from "@/lib/self-signup";
import { db } from "@/lib/db";
import { keepWorkspace } from "@/lib/keep-free";

export type StartState = { error?: StartError; values?: { name: string; slug: string; url: string } };

// 만들기. 로그인 계정만, Free 제한과 빈도 제한은 DB 함수가 확인한다(화면에서 막는 것은 안내일 뿐이다)
export async function startWorkspace(_prev: StartState, f: FormData): Promise<StartState> {
  const user = await currentUser();
  if (!user) redirect("/login?next=/console");
  const values = { name: String(f.get("name") ?? "").slice(0, 200), slug: String(f.get("slug") ?? "").slice(0, 100), url: String(f.get("url") ?? "").slice(0, 2048) };
  await ensureAccount(user); // 새 계정이면 accounts 행과 약관 동의 기록을 먼저 만든다
  const r = await createFreeWorkspace(user, values);
  if (!r.ok) return { error: r.error, values };
  // link 랜딩에서 온 새 계정: 위젯 설치 안내 대신 링크 목록의 새 링크 창으로 간다
  const lu = LINK_HOST.test((await headers()).get("host") ?? "") ? linkPrefill(f.get("link_url")) : null;
  if (lu) redirect(`/console/${r.slug}/links?new=1&url=${encodeURIComponent(lu)}`);
  redirect(`/console?setup=${r.slug}/${r.widgetKey}`);
}

// 첫 설치 화면이 2초마다 묻는다: 이 위젯의 config 요청이 한 번이라도 왔는가. 이 워크스페이스의 멤버만 답을 받는다
export async function widgetSeen(slug: string, key: string): Promise<boolean> {
  const user = await currentUser();
  if (!user) return false;
  const ws = await db().from("workspaces").select("id,owner_account_id").eq("slug", slug).maybeSingle();
  if (!ws.data) return false;
  if (ws.data.owner_account_id !== user.id) {
    const m = await db().from("memberships").select("status").eq("workspace_id", ws.data.id).eq("account_id", user.id).eq("status", "active").maybeSingle();
    if (!m.data) return false;
  }
  const w = await db().from("widgets").select("first_seen_at").eq("workspace_id", ws.data.id).eq("key", key).maybeSingle();
  return !!w.data?.first_seen_at;
}

// Business 끝남: 남길 워크스페이스 고르기(시안 WorkspaceDowngradePick). 소유자 본인만, DB 함수가 소유와 상태를 다시 확인한다
export async function keepWorkspaceAction(f: FormData) {
  const user = await currentUser();
  if (!user) redirect("/login?next=/console");
  const slug = String(f.get("keep") ?? "");
  const ws = (await db().from("workspaces").select("id,slug").eq("slug", slug).eq("owner_account_id", user.id).maybeSingle()).data as { id: string; slug: string } | null;
  if (!ws) redirect("/console?keeperr=1");
  try { await keepWorkspace(user.id, ws.id, "console"); } catch { redirect("/console?keeperr=1"); }
  redirect(`/console/${ws.slug}/inbox`);
}
