"use server";
import { revalidatePath } from "next/cache";
import { currentUser, requireAccount } from "@/lib/console-auth";
import { FavoriteError, setFavorite } from "@/lib/app-favorites-data";
import type { AppId } from "@/lib/app-favorites";

// 별 바꾸기(레일, 팝오버, 포털이 같이 부른다). 로그인과 워크스페이스 멤버는 서버가 확인한다.
// 갱신: 성공하면 전체 레이아웃을 revalidate 해서 서버가 그리는 레일이 바로 바뀌고, 클라이언트는 돌려받은 목록으로 별 상태를 맞춘다.
export async function toggleFavoriteAction(ws: string, app: string, on: boolean): Promise<{ ok: true; favorites: AppId[] } | { ok: false; error: string }> {
  if (!(await currentUser())) return { ok: false, error: "unauthorized" };
  const ctx = await requireAccount(ws, undefined, { allowLocked: true, allowOverLimit: true });
  try {
    const favorites = await setFavorite(ctx.workspace.id, ctx.account.id, ctx.workspace.settings, app, on);
    revalidatePath("/", "layout");
    return { ok: true, favorites };
  } catch (e) {
    if (e instanceof FavoriteError) return { ok: false, error: e.message };
    throw e;
  }
}
