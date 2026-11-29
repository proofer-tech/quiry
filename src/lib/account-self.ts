import "server-only";
import { db, must } from "./db";
import { isLocale, t } from "./i18n";
import { isAnimal, isColor } from "./avatar";
import { avatarPathOf, signAvatarUrl } from "./avatar-sign";
import { OPERATOR_TYPES } from "./notify/subscriptions";
import type { ConsoleCtx } from "./console-auth";

// 내 계정 동작 중 콘솔 서버 액션(settings/profile/actions.ts, api/console/[ws]/notifications/push)과 MCP 도구가 같이 쓰는 부분.
type Acc = Pick<ConsoleCtx, "account" | "locale">;

const AVATAR_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
export const AVATAR_MAX = 2 * 1024 * 1024;

// 사진 올리기: avatars 버킷의 <account id>/ 아래에만 둔다. 계정에 붙이는 것은 저장할 때다.
export async function putAvatar(ctx: Acc, type: string, bytes: Buffer): Promise<{ error: string } | { url?: string }> {
  const L = ctx.locale;
  const ext = AVATAR_TYPES[type];
  if (!ext) return { error: t(L, "settings.profile.photoTypes") };
  if (bytes.length > AVATAR_MAX) return { error: t(L, "settings.profile.photoSize") };
  const path = `${ctx.account.id}/${Date.now()}.${ext}`;
  const up = await db().storage.from("avatars").upload(path, bytes, { contentType: type, upsert: false });
  if (up.error) return { error: t(L, "settings.validation.uploadFailed") };
  return { url: (await signAvatarUrl(`storage:${path}`)) ?? undefined };
}

// 이름, 기본 그림, 배경색, 사진, 언어 저장. 사진은 지금 쓰는 값이거나 내 폴더에 올린 값만 받는다. 오류 문구 또는 null
export async function saveAccountProfile(ctx: Acc, i: { name: string; animal: string; color: string; photo: string; locale: string }): Promise<string | null> {
  const L = ctx.locale;
  const name = i.name.trim();
  if (!name) return t(L, "settings.groups.errorName");
  if (name.length > 40) return t(L, "settings.profile.nameTooLong");
  if (!isLocale(i.locale)) return t(L, "settings.profile.pickLanguage");
  if (!isAnimal(i.animal) || !isColor(i.color)) return t(L, "settings.profile.pickAvatar");
  if (i.photo) {
    const path = avatarPathOf(i.photo);
    if (path ? !path.startsWith(`${ctx.account.id}/`) : i.photo !== ctx.account.avatar_url) return t(L, "settings.profile.reuploadPhoto");
  }
  const photoPath = avatarPathOf(i.photo);
  must(await db().from("accounts").update({ name, avatar_animal: i.animal, avatar_color: i.color, avatar_url: photoPath ? `storage:${photoPath}` : i.photo || null, locale: i.locale }).eq("id", ctx.account.id).select("id"));
  return null;
}

// 운영자 본인의 웹 푸시 구독. 오류 코드 또는 null
async function pushAdapterId(wsId: string) {
  const r = must(await db().from("channel_adapters").select("id").eq("workspace_id", wsId).eq("kind", "web_push").eq("audience", "operator").limit(1)) as { id: string }[];
  return r[0]?.id ?? null;
}
type Subs = { id: string; target: { subscription?: { endpoint?: string } } }[];
export async function saveMyPush(wsId: string, accountId: string, subscription: { endpoint: string }, label: string | null): Promise<"web_push_adapter_missing" | null> {
  const adapterId = await pushAdapterId(wsId);
  if (!adapterId) return "web_push_adapter_missing";
  const mine = must(await db().from("subscriptions").select("id,target").eq("workspace_id", wsId).eq("account_id", accountId).eq("adapter_id", adapterId)) as Subs;
  const hit = mine.find((s) => s.target?.subscription?.endpoint === subscription.endpoint);
  const target = { subscription, label };
  if (hit) await db().from("subscriptions").update({ target, enabled: true }).eq("id", hit.id);
  else await db().from("subscriptions").insert({ workspace_id: wsId, adapter_id: adapterId, account_id: accountId, target, notification_types: OPERATOR_TYPES.map((x) => x.key) });
  return null;
}
export async function removeMyPush(wsId: string, accountId: string, endpoint: string | undefined) {
  const adapterId = await pushAdapterId(wsId);
  const mine = must(await db().from("subscriptions").select("id,target").eq("workspace_id", wsId).eq("account_id", accountId).eq("adapter_id", adapterId ?? "")) as Subs;
  for (const s of mine.filter((s) => s.target?.subscription?.endpoint === endpoint)) await db().from("subscriptions").delete().eq("id", s.id);
}
