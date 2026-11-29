"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { isLocale, t } from "@/lib/i18n";
import { db, must } from "@/lib/db";
import { redirect } from "next/navigation";
import { requireAccount, supabaseServer } from "@/lib/console-auth";
import { withdrawAccount } from "@/lib/privacy";
import { isAnimal, isColor } from "@/lib/avatar";
import { avatarPathOf, signAvatarUrl } from "@/lib/avatar-sign";

type R = { ok?: true; error?: string; url?: string };
const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

// 사진 올리기: avatars 버킷의 <account id>/ 아래에만 둔다. 계정에 붙이는 것은 저장할 때다.
export async function uploadAvatar(ws: string, f: FormData): Promise<R> {
  const ctx = await requireAccount(ws);
  const L = ctx.locale;
  const file = f.get("file");
  if (!(file instanceof File)) return { error: t(L, "settings.validation.chooseFile") };
  const ext = TYPES[file.type];
  if (!ext) return { error: t(L, "settings.profile.photoTypes") };
  if (file.size > 2 * 1024 * 1024) return { error: t(L, "settings.profile.photoSize") };
  const path = `${ctx.account.id}/${Date.now()}.${ext}`;
  const up = await db().storage.from("avatars").upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false });
  if (up.error) return { error: t(L, "settings.validation.uploadFailed") };
  return { ok: true, url: (await signAvatarUrl(`storage:${path}`)) ?? undefined };
}

// 이름, 기본 그림, 배경색, 사진 저장. photo 는 쓸 사진 주소이고 비우면 기본 그림을 쓴다.
// 사진 주소는 지금 쓰는 값이거나 내 폴더에 올린 값만 받는다(남의 주소를 넣지 못하게).
export async function saveProfile(ws: string, f: FormData): Promise<R> {
  const ctx = await requireAccount(ws);
  const L = ctx.locale;
  const name = String(f.get("name") ?? "").trim();
  const animal = String(f.get("animal") ?? ""), color = String(f.get("color") ?? "");
  const photo = String(f.get("photo") ?? "");
  if (!name) return { error: t(L, "settings.groups.errorName") };
  if (name.length > 40) return { error: t(L, "settings.profile.nameTooLong") };
  const locale = String(f.get("locale") ?? "ko");
  if (!isLocale(locale)) return { error: t(L, "settings.profile.pickLanguage") };
  if (!isAnimal(animal) || !isColor(color)) return { error: t(L, "settings.profile.pickAvatar") };
  if (photo) {
    // 내 폴더에 올린 사진(서명 주소로 받아도 경로로 되돌린다)이거나 지금 쓰는 외부 사진 주소만 받는다
    const path = avatarPathOf(photo);
    if (path ? !path.startsWith(`${ctx.account.id}/`) : photo !== ctx.account.avatar_url) return { error: t(L, "settings.profile.reuploadPhoto") };
  }
  const photoPath = avatarPathOf(photo);
  must(await db().from("accounts").update({ name, avatar_animal: animal, avatar_color: color, avatar_url: photoPath ? `storage:${photoPath}` : photo || null, locale }).eq("id", ctx.account.id).select("id"));
  // html lang 이 따라가도록 쿠키에도 심는다
  (await cookies()).set("q_locale", locale, { path: "/", maxAge: 31536000, sameSite: "lax" });
  revalidatePath(`/console/${ws}`, "layout");
  return { ok: true };
}

// 계정 탈퇴: 이메일을 입력해야 하고, 소유한 워크스페이스가 있으면 막는다. 지우고 나면 로그인 화면으로 보낸다.
export async function withdraw(ws: string, f: FormData) {
  const ctx = await requireAccount(ws);
  const back = `/console/${ws}/settings/profile`;
  if (String(f.get("typed") ?? "").trim().toLowerCase() !== ctx.account.email.toLowerCase()) redirect(`${back}?e=email`);
  let r: Awaited<ReturnType<typeof withdrawAccount>>;
  try { r = await withdrawAccount(ctx.account.id); } catch { redirect(`${back}?e=failed`); }
  if ("blocked" in r) redirect(`${back}?e=owner`);
  try { await (await supabaseServer()).auth.signOut(); } catch { /* 계정이 이미 지워져 세션만 남은 경우 */ }
  redirect("/login");
}
