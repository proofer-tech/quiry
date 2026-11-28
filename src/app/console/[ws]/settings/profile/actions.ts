"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { isLocale } from "@/lib/i18n";
import { db, must } from "@/lib/db";
import { requireAccount } from "@/lib/console-auth";
import { isAnimal, isColor } from "@/lib/avatar";

type R = { ok?: true; error?: string; url?: string };
const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

// 사진 올리기: avatars 버킷의 <account id>/ 아래에만 둔다. 계정에 붙이는 것은 저장할 때다.
export async function uploadAvatar(ws: string, f: FormData): Promise<R> {
  const ctx = await requireAccount(ws);
  const file = f.get("file");
  if (!(file instanceof File)) return { error: "파일을 골라 주세요." };
  const ext = TYPES[file.type];
  if (!ext) return { error: "png, jpg, webp 파일만 올릴 수 있어요." };
  if (file.size > 2 * 1024 * 1024) return { error: "2MB 이하 파일만 올릴 수 있어요." };
  const path = `${ctx.account.id}/${Date.now()}.${ext}`;
  const up = await db().storage.from("avatars").upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false });
  if (up.error) return { error: "올리지 못했어요. 다시 시도해 주세요." };
  return { ok: true, url: db().storage.from("avatars").getPublicUrl(path).data.publicUrl };
}

// 이름, 기본 그림, 배경색, 사진 저장. photo 는 쓸 사진 주소이고 비우면 기본 그림을 쓴다.
// 사진 주소는 지금 쓰는 값이거나 내 폴더에 올린 값만 받는다(남의 주소를 넣지 못하게).
export async function saveProfile(ws: string, f: FormData): Promise<R> {
  const ctx = await requireAccount(ws);
  const name = String(f.get("name") ?? "").trim();
  const animal = String(f.get("animal") ?? ""), color = String(f.get("color") ?? "");
  const photo = String(f.get("photo") ?? "");
  if (!name) return { error: "이름을 입력해 주세요." };
  if (name.length > 40) return { error: "이름은 40자까지 쓸 수 있어요." };
  const locale = String(f.get("locale") ?? "ko");
  if (!isLocale(locale)) return { error: "언어를 골라 주세요." };
  if (!isAnimal(animal) || !isColor(color)) return { error: "기본 그림과 배경색을 골라 주세요." };
  if (photo) {
    const mine = db().storage.from("avatars").getPublicUrl(`${ctx.account.id}/`).data.publicUrl;
    if (photo !== ctx.account.avatar_url && !photo.startsWith(mine)) return { error: "사진을 다시 올려 주세요." };
  }
  must(await db().from("accounts").update({ name, avatar_animal: animal, avatar_color: color, avatar_url: photo || null, locale }).eq("id", ctx.account.id).select("id"));
  // html lang 이 따라가도록 쿠키에도 심는다
  (await cookies()).set("q_locale", locale, { path: "/", maxAge: 31536000, sameSite: "lax" });
  revalidatePath(`/console/${ws}`, "layout");
  return { ok: true };
}
