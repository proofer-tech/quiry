"use server";
import { revalidatePath } from "next/cache";
import { assertCan, currentUser, requireAccount } from "@/lib/console-auth";
import { createLink, deleteLink, LinkInputError, LinkPlanError, updateLink, type LinkActor } from "@/lib/link-data";
import { shortUrl } from "@/lib/base-url";
import type { Pair, PairError } from "@/lib/link-utm";

// 링크 쓰기. 로그인, 워크스페이스 멤버, 링크 관리 권한(link.manage)은 서버가 다시 확인한다(화면에서 숨기는 것은 안내일 뿐이다).
export type LinkWriteResult =
  | { ok: true; id: string; short: string }
  | { ok: false; code: "target" | "name" | "params" | "plan" | "auth" | "fail"; errors?: PairError[] };

async function manageCtx(ws: string) {
  if (!(await currentUser())) return null;
  const ctx = await requireAccount(ws, undefined, { allowLocked: true });
  try { assertCan(ctx, "link.manage"); } catch { return null; }
  return ctx.workspace.locked_at ? null : ctx; // 잠긴 워크스페이스는 내보내기만 된다(쓰기 거부)
}
const actorOf = (id: string): LinkActor => ({ type: "operator", id });

function fail(e: unknown): LinkWriteResult {
  if (e instanceof LinkInputError) return { ok: false, code: e.code, errors: e.errors };
  if (e instanceof LinkPlanError) return { ok: false, code: "plan" };
  console.error("link write", (e as Error).message);
  return { ok: false, code: "fail" };
}

export async function createLinkAction(ws: string, input: { name: string; target_url: string; params: Pair[]; skip_screen?: boolean }): Promise<LinkWriteResult> {
  const ctx = await manageCtx(ws);
  if (!ctx) return { ok: false, code: "auth" };
  try {
    const l = await createLink(ctx.workspace.id, actorOf(ctx.account.id), { name: input.name, target_url: input.target_url, params: input.params, skip_screen: input.skip_screen });
    revalidatePath(`/link/${ctx.workspace.slug}/links`);
    return { ok: true, id: l.id, short: shortUrl(l.hash) };
  } catch (e) { return fail(e); }
}

export async function updateLinkAction(ws: string, id: string, patch: { name?: string; target_url?: string; params?: Pair[]; qr_logo?: "workspace" | "none"; status?: "active" | "paused"; skip_screen?: boolean }): Promise<LinkWriteResult> {
  const ctx = await manageCtx(ws);
  if (!ctx) return { ok: false, code: "auth" };
  try {
    const l = await updateLink(ctx.workspace.id, actorOf(ctx.account.id), id, patch);
    if (!l) return { ok: false, code: "fail" };
    revalidatePath(`/link/${ctx.workspace.slug}/links`, "layout");
    return { ok: true, id: l.id, short: shortUrl(l.hash) };
  } catch (e) { return fail(e); }
}

export async function deleteLinkAction(ws: string, id: string): Promise<{ ok: boolean }> {
  const ctx = await manageCtx(ws);
  if (!ctx) return { ok: false };
  try {
    await deleteLink(ctx.workspace.id, actorOf(ctx.account.id), id);
    revalidatePath(`/link/${ctx.workspace.slug}/links`, "layout");
    return { ok: true };
  } catch (e) {
    console.error("link delete", (e as Error).message);
    return { ok: false };
  }
}
