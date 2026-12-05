import { notFound } from "next/navigation";
import { siteSettingsTitle } from "@/lib/console-title";
import { revalidatePath } from "next/cache";
import { db, must } from "@/lib/db";
import { requireAccount } from "@/lib/console-auth";
import { canSite } from "@/lib/site-scope";
import { visibleSites } from "@/lib/settings/sites";
import { siteOp } from "@/lib/site-ops";
import { effectiveSite, isSection, WS_DEFAULT_COLS, type SiteRow } from "@/lib/site-view";
import { t } from "@/lib/i18n";
import InheritSection from "@/components/console/InheritSection";
import FaqEditor from "./FaqEditor";
import IntroForm from "./IntroForm";
import ContactForm from "./ContactForm";
import { parseRequired, DEFAULT_REQUIRED } from "@/lib/contact-fields";

export const dynamic = "force-dynamic";

export const generateMetadata = siteSettingsTitle("settings.site.tab.conversation");

// 사이트 > 새 대화: 소개 카드와 자주 묻는 질문. 사이트 범위는 상위 layout 이 막고, 저장 권한은 사이트별로 다시 본다.
export default async function Conversation({ params }: { params: Promise<{ ws: string; site: string }> }) {
  const { ws, site } = await params;
  const ctx = await requireAccount(ws, `/console/${ws}/settings/sites/${site}/conversation`);
  const s = (await visibleSites(ctx)).find((x) => x.key === site);
  if (!s) notFound();
  const raw = must(await db().from("widgets").select("intro_title,intro_body,faq,overrides,contact_required,notify_contact").eq("id", s.id).eq("workspace_id", ctx.workspace.id).single());
  // 같게인 섹션은 워크스페이스 값을 잠긴 채 보여 준다
  const wsRow = must(await db().from("workspaces").select(WS_DEFAULT_COLS).eq("id", ctx.workspace.id).single());
  const w = effectiveSite(wsRow as never, raw as unknown as SiteRow) as unknown as { intro_title: string | null; intro_body: string | null; faq: { q: string; a: string }[] | null; contact_required: unknown; notify_contact: { channels?: string[] } | null };
  const ch = w.notify_contact?.channels ?? ["email"]; // 알림 설정(사이트가 따로 두면 사이트 값, 아니면 워크스페이스 값)
  const own = new Set((raw as unknown as { overrides: string[] | null }).overrides ?? []);
  const manage = await canSite(ctx, "site.manage", s.id);
  const T = (k: string, v?: Record<string, string | number>) => t(ctx.locale, k, v);

  // 같게/따로 전환. 저장 버튼과 별개로 바로 반영한다(권한은 siteOp 가 다시 확인한다)
  async function setOwn(section: string, on: boolean) {
    "use server";
    if (!isSection(section)) return false;
    // ctx 는 함수(can)를 담고 있어 서버 액션 클로저로 넘길 수 없다. 액션 안에서 다시 읽는다
    const r = await siteOp(await requireAccount(ws), "site-override", { site_id: s!.id, section, own: on });
    revalidatePath(`/console/${ws}`, "layout");
    return r?.status === 200;
  }
  const sec = (key: "intro" | "contact" | "faq", title: string, children: React.ReactNode, first?: boolean) => (
    <InheritSection title={title} first={first} own={own.has(key)} locked={!manage} setOwn={setOwn.bind(null, key)} wsHref={`/console/${ws}/settings/conversation`}
      wsLabel={T("settings.site.inherit.from", { where: T("settings.site.inherit.whereConversation") })} same={T("settings.site.inherit.same")} ownLabel={T("settings.site.inherit.own")}
      ariaLabel={T("settings.site.inherit.aria", { name: title })}>{children}</InheritSection>
  );
  return (
    <>
      {sec("intro", T("settings.site.intro.title"), <IntroForm key={`i${s.id}`} ws={ws} siteId={s.id} title={w.intro_title ?? ""} body={w.intro_body ?? ""} manage={manage && own.has("intro")} locale={ctx.locale} />, true)}
      {sec("contact", T("settings.site.contact.title"), <ContactForm key={`c${s.id}${own.has("contact")}`} ws={ws} siteId={s.id} initial={parseRequired(w.contact_required) ?? DEFAULT_REQUIRED} locked={{ email: ch.includes("email"), phone: ch.includes("sms") }} notifyHref={`/console/${ws}/settings/sites/${site}/notifications`} manage={manage && own.has("contact")} locale={ctx.locale} />)}
      {sec("faq", T("settings.widgets.faqTitle"), <FaqEditor key={`f${s.id}${own.has("faq")}`} ws={ws} widgetId={s.id} initial={w.faq ?? []} manage={manage && own.has("faq")} locale={ctx.locale} />)}
    </>
  );
}
