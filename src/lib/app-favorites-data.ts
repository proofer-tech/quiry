import "server-only";
import { db, must } from "@/lib/db";
import { canToggle, favoriteApps, isAppId, railApps, type AppId } from "@/lib/app-favorites";

// 멤버별(워크스페이스 + 계정) 앱 즐겨찾기 저장소. 호출하는 쪽이 requireAccount 로 멤버십을 확인한 뒤 ws.id, account.id 를 넘긴다.
export class FavoriteError extends Error {}

async function stored(ws: string, account: string): Promise<string[]> {
  const rows = must(await db().from("app_favorites").select("app").eq("workspace_id", ws).eq("account_id", account)) as { app: string }[] | null;
  return (rows ?? []).map((r) => r.app);
}

export async function readFavorites(ws: string, account: string, settings: Record<string, unknown>): Promise<AppId[]> {
  return favoriteApps(await stored(ws, account), settings);
}

// 레일용: 지금 있는 앱을 뺀 즐겨찾기
export async function readRailApps(ws: string, account: string, settings: Record<string, unknown>, current: AppId): Promise<AppId[]> {
  return railApps(await readFavorites(ws, account, settings), current);
}

// 켜기와 끄기. 고객과 받은 문의는 끄려 하면 거절한다(켜기는 이미 켜진 것이라 그대로 둔다). 연동에서 꺼진 앱은 켤 수 없다.
export async function setFavorite(ws: string, account: string, settings: Record<string, unknown>, app: unknown, on: boolean): Promise<AppId[]> {
  if (!isAppId(app)) throw new FavoriteError("bad_app");
  if (!canToggle(app)) {
    if (!on) throw new FavoriteError("locked_app");
  } else if (on) {
    if (!favoriteApps([app], settings).includes(app)) throw new FavoriteError("app_off");
    must(await db().from("app_favorites").upsert({ workspace_id: ws, account_id: account, app }, { onConflict: "workspace_id,account_id,app", ignoreDuplicates: true }));
  } else {
    must(await db().from("app_favorites").delete().eq("workspace_id", ws).eq("account_id", account).eq("app", app));
  }
  return readFavorites(ws, account, settings);
}
