import { consentItemByKey } from "@/lib/collect";
import type { Metadata } from "next";
import { headers } from "next/headers";
import "@/styles/q-base.css";
import "../../form.css";
import { db, must } from "@/lib/db";
import { deletedFormWorkspace, isFormOpen } from "@/lib/form-submit";
import { viewerCanManageForm } from "@/lib/form-viewer";
import OwnerBar from "./OwnerBar";
import { widgetLocale, anonLocale } from "@/lib/locale";
import { t } from "@/lib/i18n";
import { loadWidget, siteOf, widgetTheme } from "@/lib/widget";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import FormPage, { type PubForm } from "./FormPage";
import { hideBrandOf } from "@/lib/brand";
import { hasFeature } from "@/lib/plan-table";
import Unavailable from "./Unavailable";

export const dynamic = "force-dynamic";
// 설문 맨 위 이름과 아이콘: 설문의 header_source 를 따른다(사이트 응대 표시와 무관). 아이콘이 없으면 화면이 이름 첫 글자를 그린다
type HeaderCols = { header_source: string; header_name: string | null; header_icon: string | null };
const headerOf = (h: HeaderCols, ws: { name: string; logo: string | null }, site: { name: string | null; display_name?: string | null; favicon_url?: string | null }) =>
  h.header_source === "workspace" ? { name: ws.name, icon: ws.logo }
  : h.header_source === "form" ? { name: h.header_name ?? "", icon: h.header_icon }
  : { name: site.display_name?.trim() || site.name?.trim() || ws.name, icon: site.favicon_url };
const wsLogo = (t: unknown) => (t as { logo?: { light?: string | null } } | null)?.logo?.light || null;

// 방문자가 보는 고객사 화면이라 quiry 브랜드 없이 '{설문 제목} - {위 이름}'. 설문이나 사이트를 못 찾으면 서비스 브랜드만
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const robots = { index: false };
  type W = { name: string | null; display_name: string | null; favicon_url: string | null; workspaces: { name: string; theme: unknown } | { name: string; theme: unknown }[] | null };
  const row = /^[0-9a-f-]{36}$/i.test(id) ? (must(await db().from("forms").select("title,header_source,header_name,header_icon,widgets(name,display_name,favicon_url,workspaces(name,theme))").eq("id", id).maybeSingle()) as ({ title: string; widgets: W | W[] | null } & HeaderCols) | null) : null;
  const w = Array.isArray(row?.widgets) ? row.widgets[0] : row?.widgets;
  const ws = Array.isArray(w?.workspaces) ? w.workspaces[0] : w?.workspaces;
  const name = row && w && ws ? headerOf(row, { name: ws.name, logo: wsLogo(ws.theme) }, w).name : "";
  return { title: { absolute: row && name ? `${row.title} - ${name}` : t(anonLocale((await headers()).get("accept-language")), "form.title.brand") }, robots };
}

type Row = { id: string; title: string; status: string; submit_by: string; done_message: string; popup_close_seconds: number | null; widget_id: string; workspace_id: string; verify_contact: boolean; one_per_person: boolean; allow_draft: boolean } & HeaderCols;

// 방문자 단독 주소 form.quiry.me/f/<설문 id>. 열려 있고 누구나 낼 수 있는 설문만 입력 화면을 보이고, 그 밖은 닫힘 안내만 보인다.
// ponytail: submit_by 가 verified, members 인 설문은 여전히 닫힘으로 본다(멤버 세션 연동 전). 연락처 인증, 한 사람당 하나, 임시저장은 인증 화면을 거친다
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ embed?: string }> }) {
  const { id } = await params;
  const em = (await searchParams).embed, embed = em === "1" || em === "layer" || em === "inline", layer = em === "layer", inline = em === "inline";
  const accept = (await headers()).get("accept-language");
  const row = /^[0-9a-f-]{36}$/i.test(id)
    ? (must(await db().from("forms").select("id,title,status,submit_by,done_message,popup_close_seconds,widget_id,workspace_id,verify_contact,one_per_person,allow_draft,header_source,header_name,header_icon").eq("id", id).maybeSingle()) as Row | null)
    : null;
  const site = row ? (must(await db().from("widgets").select("key,workspaces(slug)").eq("id", row.widget_id).maybeSingle()) as { key: string; workspaces: { slug: string } | { slug: string }[] } | null) : null;
  const slug = site ? (Array.isArray(site.workspaces) ? site.workspaces[0]?.slug : site.workspaces?.slug) : null;
  const ctx = site && slug ? await loadWidget(slug, site.key).catch(() => null) : null;
  // 지운 설문은 이름 없는 닫힘 안내(404 가 아니다). 닫힘 신호는 lib/form-submit.ts 의 ClosedSignal 과 같은 뜻이다
  if (!row && /^[0-9a-f-]{36}$/i.test(id)) {
    const wsId = await deletedFormWorkspace(id);
    if (wsId) {
      const w = must(await db().from("workspaces").select("slug").eq("id", wsId).maybeSingle()) as { slug: string } | null;
      const bar = !embed && w && (await viewerCanManageForm(wsId, null)) ? <OwnerBar locale={widgetLocale(null, accept)} kind="deleted" ws={w.slug} id={id} listHref={`/${w.slug}`} /> : null;
      return <Frame css={themeCss(DEFAULT_THEME)} embed={embed} bar={bar}><FormPage embed={embed} layer={layer} locale={widgetLocale(null, accept)} closed="closed" form={null} brand /></Frame>;
    }
  }
  if (!row || !ctx) return <Frame css={themeCss(DEFAULT_THEME)} embed={embed}><FormPage embed={embed} layer={layer} locale={widgetLocale(null, accept)} closed="missing" form={null} brand /></Frame>;

  // 임베드(inline)는 form_embed 기능(Business). 아니면(내려간 경우 포함) 설문을 그리지 않고 부모 로더에 알린다
  if (inline && !hasFeature(ctx.workspace, "form_embed")) return <Unavailable />;
  const locale = widgetLocale(siteOf(ctx), accept);
  const theme = widgetTheme(ctx);
  const open = row.status === "open" && row.submit_by === "anyone"; // 실제 제출 가능 여부(closedReason 규칙 유지)
  const shown = isFormOpen(row); // OwnerBar 의 공개하기 노출은 공통 판정
  const qs = open
    ? (must(await db().from("form_questions").select("key,kind,label,required,placeholder,help_text,hidden,options,max_length,display,max_choices,allow_other,consent").eq("form_id", row.id).order("position")) as (PubForm["questions"][number] & { consent?: { item_id: string; night?: boolean } | null })[])
    : [];
  // 약관과 동의 질문: 배포한 가장 새 문구를 읽어 붙인다(제출 때 기록하는 문구와 같다)
  const latest = async (item: string) => ((must(await db().from("consent_texts").select("body").eq("item_id", item).not("published_at", "is", null).order("effective_on", { ascending: false }).order("seq", { ascending: false }).limit(1)) as { body: string }[])[0]?.body ?? "");
  const night = qs.some((q) => q.kind === "consent" && q.consent?.night) ? await consentItemByKey(row.workspace_id, "night_ad", row.widget_id) : null;
  for (const q of qs) if (q.kind === "consent" && q.consent) q.consent = { ...q.consent, text: await latest(q.consent.item_id), night: q.consent.night === true && !!night, nightText: night ? await latest(night.id) : "" } as never;
  const origin = (ctx.widget.allowed_origins ?? []).find((o) => /^https?:\/\//i.test(o)) ?? null; // 워크스페이스 사이트 주소
  // 편집 권한이 있는 멤버가 단독 주소(팝업 아님)에서 닫힌 설문을 보면 맨 위 줄을 얹는다
  const bar = !embed && !shown && (await viewerCanManageForm(row.workspace_id, row.widget_id))
    ? <OwnerBar locale={locale} kind={row.status === "archived" ? "archived" : "private"} ws={slug!} id={row.id} listHref={`/console/${slug}/${site!.key}`} /> : null;
  const form: PubForm = { id: row.id, title: row.title, done: row.done_message, gate: row.verify_contact || row.one_per_person || row.allow_draft, once: row.one_per_person, draft: row.allow_draft, questions: qs.filter((q) => !q.hidden), closeAfter: inline ? null : row.popup_close_seconds };
  return (
    <Frame css={themeCss(theme)} embed={embed} inline={inline} bar={bar}>
      <FormPage
        embed={embed} layer={layer} locale={locale} closed={open ? null : "closed"} form={form} brand={!hideBrandOf(ctx.workspace, "form")}
        site={{ ...headerOf(row, { name: ctx.workspace.name, logo: wsLogo(ctx.workspace.theme) }, ctx.widget), ws: slug!, widget: site!.key, url: origin }}
        supabase={{ url: process.env.SUPABASE_URL!, key: process.env.SUPABASE_PUBLISHABLE_KEY! }}
      />
    </Frame>
  );
}

function Frame({ css, embed, inline, bar, children }: { css: string; embed: boolean; inline?: boolean; bar?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className={embed ? (inline ? "vf-root embed inline" : "vf-root embed") : bar ? "vf-root hasbar" : "vf-root"}>
      {bar}
      {css ? <style dangerouslySetInnerHTML={{ __html: css }} /> : null}
      {children}
    </div>
  );
}
