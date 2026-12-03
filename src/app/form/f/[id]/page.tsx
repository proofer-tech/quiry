import { headers } from "next/headers";
import "@/styles/q-base.css";
import "../../form.css";
import { db, must } from "@/lib/db";
import { isDeletedForm } from "@/lib/form-submit";
import { widgetLocale } from "@/lib/locale";
import { loadWidget, siteOf, widgetTheme } from "@/lib/widget";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import FormPage, { type PubForm } from "./FormPage";

export const dynamic = "force-dynamic";
export const metadata = { title: "quiry 폼", robots: { index: false } };

type Row = { id: string; title: string; status: string; submit_by: string; done_message: string; popup_close_seconds: number | null; widget_id: string; workspace_id: string; verify_contact: boolean; one_per_person: boolean; allow_draft: boolean };

// 방문자 단독 주소 form.quiry.me/f/<설문 id>. 열려 있고 누구나 낼 수 있는 설문만 입력 화면을 보이고, 그 밖은 닫힘 안내만 보인다.
// ponytail: submit_by 가 verified, members 인 설문은 여전히 닫힘으로 본다(멤버 세션 연동 전). 연락처 인증, 한 사람당 하나, 임시저장은 인증 화면을 거친다
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ embed?: string }> }) {
  const { id } = await params;
  const em = (await searchParams).embed, embed = em === "1" || em === "layer", layer = em === "layer";
  const accept = (await headers()).get("accept-language");
  const row = /^[0-9a-f-]{36}$/i.test(id)
    ? (must(await db().from("forms").select("id,title,status,submit_by,done_message,popup_close_seconds,widget_id,workspace_id,verify_contact,one_per_person,allow_draft").eq("id", id).maybeSingle()) as Row | null)
    : null;
  const site = row ? (must(await db().from("widgets").select("key,workspaces(slug)").eq("id", row.widget_id).maybeSingle()) as { key: string; workspaces: { slug: string } | { slug: string }[] } | null) : null;
  const slug = site ? (Array.isArray(site.workspaces) ? site.workspaces[0]?.slug : site.workspaces?.slug) : null;
  const ctx = site && slug ? await loadWidget(slug, site.key).catch(() => null) : null;
  // 지운 설문은 이름 없는 닫힘 안내(404 가 아니다). 닫힘 신호는 lib/form-submit.ts 의 ClosedSignal 과 같은 뜻이다
  if (!row && /^[0-9a-f-]{36}$/i.test(id) && (await isDeletedForm(id))) return <Frame css={themeCss(DEFAULT_THEME)} embed={embed}><FormPage embed={embed} layer={layer} locale={widgetLocale(null, accept)} closed="closed" form={null} brand /></Frame>;
  if (!row || !ctx) return <Frame css={themeCss(DEFAULT_THEME)} embed={embed}><FormPage embed={embed} layer={layer} locale={widgetLocale(null, accept)} closed="missing" form={null} brand /></Frame>;

  const locale = widgetLocale(siteOf(ctx), accept);
  const theme = widgetTheme(ctx);
  const open = row.status === "open" && row.submit_by === "anyone";
  const qs = open
    ? (must(await db().from("form_questions").select("key,kind,label,required,placeholder,help_text,hidden,options,max_length,display,max_choices,allow_other").eq("form_id", row.id).order("position")) as PubForm["questions"])
    : [];
  const origin = (ctx.widget.allowed_origins ?? []).find((o) => /^https?:\/\//i.test(o)) ?? null; // 워크스페이스 사이트 주소
  const form: PubForm = { id: row.id, title: row.title, done: row.done_message, gate: row.verify_contact || row.one_per_person || row.allow_draft, once: row.one_per_person, draft: row.allow_draft, questions: qs.filter((q) => !q.hidden), closeAfter: row.popup_close_seconds };
  return (
    <Frame css={themeCss(theme)} embed={embed}>
      <FormPage
        embed={embed} layer={layer} locale={locale} closed={open ? null : "closed"} form={form} brand={ctx.workspace.plan !== "partner"}
        site={{ name: theme.name ?? "", ws: slug!, widget: site!.key, url: origin }}
        supabase={{ url: process.env.SUPABASE_URL!, key: process.env.SUPABASE_PUBLISHABLE_KEY! }}
      />
    </Frame>
  );
}

function Frame({ css, embed, children }: { css: string; embed: boolean; children: React.ReactNode }) {
  return (
    <div className={embed ? "vf-root embed" : "vf-root"}>
      {css ? <style dangerouslySetInnerHTML={{ __html: css }} /> : null}
      {children}
    </div>
  );
}
