import { formTitle } from "@/lib/form-meta";
import { notFound, redirect } from "next/navigation";
import { isFormOpen } from "@/lib/form-submit";
import { currentUser, requireAccount } from "@/lib/console-auth";
import { canSite } from "@/lib/site-scope";
import { t } from "@/lib/i18n";
import { responseCount } from "@/lib/form-responses";
import { db, must } from "@/lib/db";
import { loadSite, readSettings } from "@/lib/notify/core";
import FormSettings, { type Header, type Settings } from "./FormSettings";

export async function generateMetadata({ params }: { params: Promise<{ ws: string; id: string }> }) {
  const p = await params;
  return formTitle(p.ws, p.id, "settings");
}

export const dynamic = "force-dynamic";

// 설문 설정 탭(시안 FormSettings). id 가 default 면 기본 설문(위젯 연락처 받기)이라 DB 행 없이 기본값으로 보여 주고 저장하지 않는다.
export default async function Page({ params }: { params: Promise<{ ws: string; id: string }> }) {
  const { ws, id } = await params;
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(`/console/${ws}/f/${id}/settings`)}`);
  const ctx = await requireAccount(ws, undefined, { allowLocked: true });
  const dflt = id === "default";
  if (!dflt && !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const row = dflt ? null : (must(await db().from("forms").select("id,title,status,submit_by,widget_id,done_message,popup_close_seconds,verify_contact,one_per_person,allow_draft,notify_mode,notify_config,header_source,header_name,header_icon").eq("id", id).eq("workspace_id", ctx.workspace.id).maybeSingle()) as
    (Settings & { header_source: string; header_name: string | null; header_icon: string | null; id: string; title: string; status: string; submit_by: string; widget_id: string }) | null);
  if (!dflt && !row) notFound();
  if (row && !(await canSite(ctx, "form.read", row.widget_id)) && !(await canSite(ctx, "form.manage", row.widget_id))) notFound();
  const site = await loadSite(row?.widget_id ?? null);
  const ch = readSettings(ctx.workspace.settings, site).contact.channels;
  const manage = !dflt && !!row && (await canSite(ctx, "form.manage", row.widget_id)) && !ctx.workspace.locked_at && row.status !== "locked" && row.status !== "archived";
  const init: Settings = row
    ? { done_message: row.done_message, popup_close_seconds: row.popup_close_seconds, verify_contact: row.verify_contact, one_per_person: row.one_per_person, allow_draft: row.allow_draft, notify_mode: row.notify_mode, notify_config: row.notify_config ?? {} }
    : { done_message: t(ctx.locale, "form.settings.defaultDone"), popup_close_seconds: 3, verify_contact: false, one_per_person: false, allow_draft: false, notify_mode: "site", notify_config: {} };
  const responses = row && (await canSite(ctx, "form.response.read", row.widget_id)) ? await responseCount(row.id) : null; // 응답 보기 권한이 있을 때만 탭 숫자
  const siteName = (site as { display_name?: string | null; name?: string; favicon_url?: string | null } | null);
  const siteKey = row ? (must(await db().from("widgets").select("key").eq("id", row.widget_id).maybeSingle()) as { key: string } | null)?.key ?? null : null;
  const logo = (ctx.workspace.theme as { logo?: { light?: string | null } } | null)?.logo?.light || null;
  const header: Header = { source: (row?.header_source ?? "site") as Header["source"], name: row?.header_name ?? "", icon: row?.header_icon ?? null };
  return <FormSettings ws={ctx.workspace.slug} locale={ctx.locale} formId={id} title={row?.title ?? t(ctx.locale, "form.settings.defaultTitle")} isOpen={!row || isFormOpen(row)}
    manage={manage} isDefault={dflt} initial={init} site={{ email: ch.includes("email"), sms: ch.includes("sms"), name: siteName?.display_name ?? siteName?.name ?? "" }} responses={responses}
    header={header} headerPreview={{ wsName: ctx.workspace.name, wsLogo: logo, siteName: siteName?.display_name?.trim() || siteName?.name?.trim() || ctx.workspace.name, siteIcon: siteName?.favicon_url ?? null, siteKey }} />;
}
