"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, must } from "@/lib/db";
import { t } from "@/lib/i18n";
import { requireAccount, requirePermission } from "@/lib/console-auth";
import { deleteContactData, logDeletion } from "@/lib/privacy";
import { listFieldDefs } from "@/lib/lead";
import { logProcessing } from "@/lib/processing-log";
import { audit } from "@/lib/settings";
import { MANUAL_PATHS, manualConsent } from "@/lib/contact-consent";

// 검색 저장: 현재 조건(필터 폼 값)을 내 계정에 이름과 함께 남긴다. 테이블은 supabase/migrations 의 saved_searches
export async function saveSearch(ws: string, name: string, f: FormData) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "contact.read");
  const p = new URLSearchParams();
  for (const [k, v] of f.entries()) if (typeof v === "string" && v && !k.startsWith("$")) p.append(k, v);
  const nm = name.trim().slice(0, 60) || t(ctx.locale, "console.contacts.savedSearchDefaultName");
  const row = must(await db().from("saved_searches").insert({
    workspace_id: ctx.workspace.id, account_id: ctx.account.id, name: nm, query: p.toString().slice(0, 1000),
  }).select("id").single()) as { id: string };
  await audit(ctx, "saved_search.created", "saved_search", row.id, { name: nm });
  revalidatePath(`/lead/${ws}`);
  redirect(`/console/${ws}${p.toString() ? `?${p}` : ""}`);
}

// 고객 목록에 켜 둘 추가 필드 열: 내 멤버십(계정-워크스페이스)에만 남긴다. 이 워크스페이스의 필드 id 만 받는다.
export async function setContactColumns(ws: string, f: FormData) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "contact.read");
  const ids = new Set(f.getAll("col").filter((x): x is string => typeof x === "string"));
  const keep = (await listFieldDefs(ctx.workspace.id)).filter((d) => ids.has(d.id)).map((d) => d.id);
  must(await db().from("memberships").update({ contact_columns: keep }).eq("workspace_id", ctx.workspace.id).eq("account_id", ctx.account.id).select("account_id"));
  revalidatePath(`/lead/${ws}`);
}

export async function deleteSearch(ws: string, id: string) {
  const ctx = await requireAccount(ws);
  await requirePermission(ctx, "contact.read");
  const rows = must(await db().from("saved_searches").delete().eq("id", id).eq("workspace_id", ctx.workspace.id).eq("account_id", ctx.account.id).select("id")) as unknown[];
  if (rows.length) await audit(ctx, "saved_search.deleted", "saved_search", id);
  revalidatePath(`/lead/${ws}`);
}

// 고객 삭제: 연락처, 기기, 대화, 메시지, 알림 기록을 지운다. 지운 개수만 deletion_log 에 남긴다.
export async function deleteContact(ws: string, id: string) {
  const ctx = await requireAccount(ws, undefined, { allowOverLimit: true }); // 연락처 1,000명 초과로 잠겨도 지우기는 열려 있다
  await requirePermission(ctx, "contact.delete");
  const own = must(await db().from("contacts").select("id").eq("id", id).eq("workspace_id", ctx.workspace.id).maybeSingle()) as { id: string } | null;
  if (!own) redirect(`/console/${ws}`);
  try {
    await logDeletion("contact", ctx.workspace.id, ctx.account.id, await deleteContactData(ctx.workspace.id, id));
    await logProcessing(ctx, "contact.delete", { type: "contact", id });
  } catch { redirect(`/console/${ws}/contacts/${id}?e=delete`); }
  revalidatePath(`/lead/${ws}`);
  redirect(`/console/${ws}`);
}

// 수신 동의 직접 입력(D37). 경로와 증빙이 없으면 서버에서도 저장하지 않는다. 저장은 cmd_consent(manual) 한 곳이다.
export async function manualConsentAction(ws: string, contactId: string, f: { item: string; path: string; evidence: string; date: string }): Promise<{ ok: boolean }> {
  const ctx = await requireAccount(ws, undefined, { allowOverLimit: true }); // 연락처 1,000명 초과로 잠겨도 동의 기록은 막지 않는다(동의 이력은 법적 증빙이다)
  await requirePermission(ctx, "term.write");
  const path = MANUAL_PATHS.includes(f.path as (typeof MANUAL_PATHS)[number]) ? f.path : "";
  const evidence = typeof f.evidence === "string" ? f.evidence.trim().slice(0, 500) : "";
  const uuid = /^[0-9a-f-]{36}$/i;
  if (!path || !evidence || !uuid.test(f.item) || !uuid.test(contactId) || (f.date && !/^\d{4}-\d{2}-\d{2}$/.test(f.date))) return { ok: false };
  const c = must(await db().from("contacts").select("id").eq("workspace_id", ctx.workspace.id).eq("id", contactId).maybeSingle());
  if (!c) return { ok: false };
  try { await manualConsent(ctx.workspace.id, ctx.account.id, { contact_id: contactId, item_id: f.item, path, evidence, occurred_at: f.date ? `${f.date}T00:00:00+09:00` : undefined }); } catch { return { ok: false }; }
  revalidatePath(`/lead/${ws}/contacts/${contactId}`);
  return { ok: true };
}
