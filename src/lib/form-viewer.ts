import "server-only";
import { currentUser } from "./console-auth";
import { db, must, rpc } from "./db";

// 단독 주소를 보는 사람이 그 설문을 고칠 수 있는 멤버인가(form.manage). 로그인하지 않았거나 멤버가 아니면 false 이고 어디로도 보내지 않는다.
// siteId 가 null(지운 설문은 사이트를 알 수 없다)이면 모든 사이트 범위 그룹만 통과한다.
export async function viewerCanManageForm(workspaceId: string, siteId: string | null): Promise<boolean> {
  const user = await currentUser();
  if (!user) return false;
  const ws = must(await db().from("workspaces").select("owner_account_id").eq("id", workspaceId).maybeSingle()) as { owner_account_id: string | null } | null;
  if (!ws) return false;
  if (ws.owner_account_id === user.id) return true;
  const m = must(await db().from("memberships").select("status").eq("workspace_id", workspaceId).eq("account_id", user.id).maybeSingle()) as { status: string } | null;
  if (m?.status !== "active") return false;
  return (await rpc<boolean>("account_has_site_permission", { p_account: user.id, p_ws: workspaceId, p_site: siteId, p_keys: ["form.manage"] })) === true;
}
