import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { rpc } from "../db";
import { requireAccount, requirePermission, type ConsoleCtx } from "../console-auth";

// 설정 화면 공통: 로그인, 권한, 감사 이벤트
export async function settingsCtx(ws: string, perm?: string, path = "settings") {
  const ctx = await requireAccount(ws, `/console/${ws}/${path}`);
  if (perm) await requirePermission(ctx, perm);
  return ctx;
}

// 설정 변경은 모두 이벤트로 남긴다(운영자 전용이라 visibility internal)
export async function audit(ctx: ConsoleCtx, type: string, aggType: string, aggId: string, payload: Record<string, unknown> = {}) {
  await rpc("emit_event", {
    p_ws: ctx.workspace.id, p_type: type, p_agg_type: aggType, p_agg_id: aggId,
    p_actor: { type: "operator", id: ctx.account.id }, p_payload: { ...payload, visibility: "internal" },
  });
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const newApiToken = () => `qry_${randomBytes(24).toString("base64url")}`;
export const newSecret = () => randomBytes(32).toString("hex");

export function done(ws: string, sub: string) {
  revalidatePath(`/console/${ws}/settings${sub ? `/${sub}` : ""}`);
}

export const str = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").trim().slice(0, max);

export const AREA_LABEL: Record<string, string> = {
  conversation: "대화", contact: "고객", widget: "위젯", theme: "테마", notification: "알림", member: "구성원", workspace: "워크스페이스",
};
