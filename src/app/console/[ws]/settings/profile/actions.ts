"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { t } from "@/lib/i18n";
import { redirect } from "next/navigation";
import { requireAccount, supabaseServer } from "@/lib/console-auth";
import { withdrawAccount } from "@/lib/privacy";
import { putAvatar, saveAccountProfile } from "@/lib/account-self";

type R = { ok?: true; error?: string; url?: string };

// 사진 올리기: avatars 버킷의 <account id>/ 아래에만 둔다. 계정에 붙이는 것은 저장할 때다.
export async function uploadAvatar(ws: string, f: FormData): Promise<R> {
  const ctx = await requireAccount(ws);
  const file = f.get("file");
  if (!(file instanceof File)) return { error: t(ctx.locale, "settings.validation.chooseFile") };
  const r = await putAvatar(ctx, file.type, Buffer.from(await file.arrayBuffer()));
  return "error" in r ? r : { ok: true, url: r.url };
}

// 이름, 기본 그림, 배경색, 사진 저장. photo 는 쓸 사진 주소이고 비우면 기본 그림을 쓴다.
// 사진 주소는 지금 쓰는 값이거나 내 폴더에 올린 값만 받는다(남의 주소를 넣지 못하게).
export async function saveProfile(ws: string, f: FormData): Promise<R> {
  const ctx = await requireAccount(ws);
  const locale = String(f.get("locale") ?? "ko");
  const error = await saveAccountProfile(ctx, { name: String(f.get("name") ?? ""), animal: String(f.get("animal") ?? ""), color: String(f.get("color") ?? ""), photo: String(f.get("photo") ?? ""), locale });
  if (error) return { error };
  // html lang 이 따라가도록 쿠키에도 심는다
  (await cookies()).set("q_locale", locale, { path: "/", maxAge: 31536000, sameSite: "lax" });
  revalidatePath(`/console/${ws}`, "layout");
  return { ok: true };
}

// 계정 탈퇴: 이메일을 입력해야 하고, 소유한 워크스페이스가 있으면 막는다. 지우고 나면 로그인 화면으로 보낸다.
export async function withdraw(ws: string, f: FormData) {
  const ctx = await requireAccount(ws);
  const back = `/console/${ws}/settings/profile?app=family`; // 내 정보는 quiry.me 패밀리 설정에서만 연다
  if (String(f.get("typed") ?? "").trim().toLowerCase() !== ctx.account.email.toLowerCase()) redirect(`${back}&e=email`);
  let r: Awaited<ReturnType<typeof withdrawAccount>>;
  try { r = await withdrawAccount(ctx.account.id); } catch { redirect(`${back}&e=failed`); }
  if ("blocked" in r) redirect(`${back}&e=owner`);
  try { await (await supabaseServer()).auth.signOut(); } catch { /* 탈퇴 예약으로 이미 세션이 끊긴 경우 */ }
  redirect("/login");
}
