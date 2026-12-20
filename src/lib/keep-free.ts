import "server-only";
import { loadPlanTable } from "./plan-load";
import { plansWithLimit } from "./plan-table";
import { db, must, rpc } from "./db";
import { purgeWidgetConfig } from "./widget";

// Business 가 끝나 소유 Free 가 2개 이상이 되면 남길 1개를 고른다(DB 함수 keep_free_workspace 가 잠금, 이벤트, 요구 해제를 한 트랜잭션에서 한다).
// 이 파일은 그 뒤 위젯 설정 캐시를 비우는 일까지 묶는다. 잠금을 푸는 쪽(set-plan.sql)은 DB 라 캐시를 못 비우므로 60초 안에 풀린다.
export type KeepState = { pickIds: string[] };

// 고를 차례인 워크스페이스(소유 + free + 열림 + keep_required_at). 2개 미만이면 고를 것이 없다
export async function keepCandidates(ownerId: string) {
  await loadPlanTable();
  const rows = must(await db().from("workspaces").select("id,slug,name,theme,created_at,widgets(count),memberships(count)")
    .eq("owner_account_id", ownerId).in("plan", plansWithLimit("workspace_limit")).is("deleted_at", null).is("locked_at", null).not("keep_required_at", "is", null)) as unknown as
    { id: string; slug: string; name: string; theme: { logo?: { light?: string } } | null; created_at: string; widgets: { count: number }[]; memberships: { count: number }[] }[];
  return rows.length >= 2 ? rows : [];
}

export async function keepWorkspace(ownerId: string, wsId: string, via: "console" | "mcp" | "auto") {
  await rpc("keep_free_workspace", { p_owner: ownerId, p_ws: wsId, p_via: via });
  const locked = must(await db().from("workspaces").select("slug").eq("owner_account_id", ownerId).not("locked_at", "is", null)) as { slug: string }[];
  await Promise.all(locked.map((w) => purgeWidgetConfig(w.slug)));
}
