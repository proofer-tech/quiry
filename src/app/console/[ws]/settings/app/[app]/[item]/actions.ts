"use server";
import { revalidatePath } from "next/cache";
import { db, must, rpc } from "@/lib/db";
import { settingsCtx } from "@/lib/settings";
import { cleanFormDefaults, cleanSendSettings } from "@/lib/app-settings";
import { saveSender } from "@/lib/send-data";

type R = { ok: boolean };
async function ctxOf(ws: string, perm: string, path: string) {
  try { return await settingsCtx(ws, perm, path); } catch { return null; }
}
async function event(account: string, wsId: string, keys: string[]) {
  await rpc("emit_event", { p_ws: wsId, p_type: "workspace.settings_updated", p_agg_type: "workspace", p_agg_id: wsId, p_actor: { type: "operator", id: account }, p_payload: { keys, visibility: "internal" } });
}

// 폼 설정: 새 설문 기본값. workspaces.settings.form_defaults 에 합쳐 쓴다
// ponytail: 읽고 쓰는 사이에 다른 설정 저장이 끼면 그 값이 되돌아간다. 설정 저장이 드물어 잠그지 않는다
export async function saveFormDefaults(ws: string, input: unknown): Promise<R> {
  const ctx = await ctxOf(ws, "workspace.settings", "settings/app/form/defaults");
  if (!ctx) return { ok: false };
  const cur = must(await db().from("workspaces").select("settings").eq("id", ctx.workspace.id).single()) as { settings: Record<string, unknown> | null };
  const settings = { ...(cur.settings ?? {}), form_defaults: cleanFormDefaults(input) };
  must(await db().from("workspaces").update({ settings }).eq("id", ctx.workspace.id).select("id"));
  await event(ctx.account.id, ctx.workspace.id, ["form_defaults"]);
  revalidatePath(`/console/${ws}/settings/app/form/defaults`);
  return { ok: true };
}

// 센드 설정: 보내는 사람과 수신 거부. 작성 화면의 보내는 사람 창과 같은 send_sender 를 쓴다(들어온 키만 바뀐다)
export async function saveSendSettings(ws: string, input: Record<string, unknown>): Promise<R> {
  const ctx = await ctxOf(ws, "send.write", "settings/app/send/sender");
  if (!ctx) return { ok: false };
  await saveSender(ctx.workspace.id, cleanSendSettings(input));
  await event(ctx.account.id, ctx.workspace.id, ["send_sender"]);
  revalidatePath(`/console/${ws}/settings/app/send`, "layout");
  return { ok: true };
}
