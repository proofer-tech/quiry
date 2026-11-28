"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { isLocale, t } from "@/lib/i18n";
import { db, must } from "@/lib/db";
import { requireAccount } from "@/lib/console-auth";
import { isAnimal, isColor } from "@/lib/avatar";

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
  return { ok: true, url: db().storage.from("avatars").getPublicUrl(path).data.publicUrl };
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
    const mine = db().storage.from("avatars").getPublicUrl(`${ctx.account.id}/`).data.publicUrl;
    if (photo !== ctx.account.avatar_url && !photo.startsWith(mine)) return { error: t(L, "settings.profile.reuploadPhoto") };
  }
  must(await db().from("accounts").update({ name, avatar_animal: animal, avatar_color: color, avatar_url: photo || null, locale }).eq("id", ctx.account.id).select("id"));
  // html lang 이 따라가도록 쿠키에도 심는다
  (await cookies()).set("q_locale", locale, { path: "/", maxAge: 31536000, sameSite: "lax" });
  revalidatePath(`/console/${ws}`, "layout");
  return { ok: true };
}
