"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, must } from "@/lib/db";
import { t } from "@/lib/i18n";
import { requireAccount, requirePermission } from "@/lib/console-auth";

// 검색 저장: 현재 조건(필터 폼 값)을 내 계정에 이름과 함께 남긴다. 테이블은 supabase/migrations 의 saved_searches
export async function saveSearch(ws: string, name: string, f: FormData) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "contact.read");
  const p = new URLSearchParams();
  for (const [k, v] of f.entries()) if (typeof v === "string" && v && !k.startsWith("$")) p.append(k, v);
  must(await db().from("saved_searches").insert({
    workspace_id: ctx.workspace.id, account_id: ctx.account.id, name: name.trim().slice(0, 60) || t(ctx.locale, "console.contacts.savedSearchDefaultName"), query: p.toString().slice(0, 1000),
  }).select("id"));
  revalidatePath(`/console/${ws}/contacts`);
  redirect(`/console/${ws}/contacts${p.toString() ? `?${p}` : ""}`);
}

export async function deleteSearch(ws: string, id: string) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "contact.read");
  must(await db().from("saved_searches").delete().eq("id", id).eq("workspace_id", ctx.workspace.id).eq("account_id", ctx.account.id).select("id"));
  revalidatePath(`/console/${ws}/contacts`);
}
