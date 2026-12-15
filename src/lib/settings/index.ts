import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { rpc } from "../db";
import { logProcessing } from "../processing-log";
import { t, type Locale } from "../i18n";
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
  // 권한 부여와 변경은 처리 기록에도 남긴다(3년 보관)
  if (/^(member\.(groups_assigned|removed|suspended|reactivated|invited)|permission_group\.)/.test(type)) await logProcessing(ctx, `permission.${type}`, { type: aggType, id: aggId }, payload);
}

/** 토큰 권한 수정의 새 키 목록: 내가 가진 권한은 고른 대로, 내가 갖지 못한 권한은 그대로 둔다(내가 가진 권한까지만 줄 수 있고 뺄 수 있다) */
export const mergeTokenKeys = (old: string[], wanted: string[], can: (k: string) => boolean) => [...old.filter((k) => !can(k)), ...new Set(wanted.filter((k) => can(k)))];

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const newApiToken = () => `qry_${randomBytes(24).toString("base64url")}`;
export const newSecret = () => randomBytes(32).toString("hex");

export function done(ws: string, sub: string) {
  revalidatePath(`/console/${ws}/settings${sub ? `/${sub}` : ""}`);
}

export const str = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").trim().slice(0, max);

// 권한 영역 이름(권한 키 앞부분). 모르는 영역은 키 그대로 보인다
const AREA_KEY: Record<string, string> = {
  conversation: "settings.groups.sectionConversation", form: "settings.groups.sectionForm", contact: "settings.notifications.audience.contact", widget: "settings.groups.areaWidget",
  theme: "settings.nav.theme", notification: "settings.nav.notifications", member: "settings.nav.members", workspace: "settings.general.workspace", link: "settings.groups.sectionLink", term: "term.docTitle",
};
export const areaLabel = (locale: Locale, area: string) => (AREA_KEY[area] ? t(locale, AREA_KEY[area]) : area);
