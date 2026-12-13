import { db, must } from "@/lib/db";
import { consoleTitle } from "@/lib/console-title";
import { appFromUrl, withApp } from "@/lib/settings-apps";
import { settingsCtx } from "@/lib/settings";
import { t } from "@/lib/i18n";
import { parseFaq } from "@/lib/widget-faq";
import FaqEditor from "../s/[site]/conversation/FaqEditor";
import IntroForm from "../s/[site]/conversation/IntroForm";
import ContactForm from "../s/[site]/conversation/ContactForm";
import { parseRequired, DEFAULT_REQUIRED } from "@/lib/contact-fields";

export const dynamic = "force-dynamic";

export const generateMetadata = consoleTitle("settings.nav.conversation", true);

// 워크스페이스 > 새 대화: 모든 사이트의 소개 카드와 자주 묻는 질문 기본값. 저장은 ws-intro, ws-faq op(권한 workspace.settings). 권한이 없으면 보기만 되고 편집은 잠긴다
export default async function Page({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ app?: string }> }) {
  const ws = (await params).ws;
  const ctx = await settingsCtx(ws, undefined, "settings/conversation");
  const w = must(await db().from("workspaces").select("intro_title,intro_body,faq,contact_required,notify_contact").eq("id", ctx.workspace.id).single()) as
    { intro_title: string | null; intro_body: string | null; faq: unknown; contact_required: unknown; notify_contact: { channels?: string[] } | null };
  const ch = w.notify_contact?.channels ?? ["email"];
  const manage = ctx.can("workspace.settings");
  return (
    <>
      <header className="q-head"><div><h1>{t(ctx.locale, "settings.nav.conversation")}</h1></div></header>
      <IntroForm ws={ws} title={w.intro_title ?? ""} body={w.intro_body ?? ""} manage={manage} locale={ctx.locale} />
      <ContactForm ws={ws} initial={parseRequired(w.contact_required) ?? DEFAULT_REQUIRED} locked={{ email: ch.includes("email"), phone: ch.includes("sms") }} notifyHref={withApp(`/console/${ws}/settings/notifications`, appFromUrl("", (await searchParams).app))} manage={manage} locale={ctx.locale} />
      <FaqEditor ws={ws} initial={parseFaq(w.faq) ?? []} manage={manage} locale={ctx.locale} />
    </>
  );
}
