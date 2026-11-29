import { notFound } from "next/navigation";
import { db, must } from "@/lib/db";
import { requireAccount } from "@/lib/console-auth";
import { canSite } from "@/lib/site-scope";
import { visibleSites } from "@/lib/settings/sites";
import FaqEditor from "./FaqEditor";
import IntroForm from "./IntroForm";

export const dynamic = "force-dynamic";

// 사이트 > 새 대화: 소개 카드와 자주 묻는 질문. 사이트 범위는 상위 layout 이 막고, 저장 권한은 사이트별로 다시 본다.
export default async function Conversation({ params }: { params: Promise<{ ws: string; site: string }> }) {
  const { ws, site } = await params;
  const ctx = await requireAccount(ws, `/console/${ws}/settings/sites/${site}/conversation`);
  const s = (await visibleSites(ctx)).find((x) => x.key === site);
  if (!s) notFound();
  const w = must(await db().from("widgets").select("intro_title,intro_body,faq").eq("id", s.id).eq("workspace_id", ctx.workspace.id).single()) as
    { intro_title: string | null; intro_body: string | null; faq: { q: string; a: string }[] | null };
  const manage = await canSite(ctx, "site.manage", s.id);
  return (
    <>
      <IntroForm key={`i${s.id}`} ws={ws} siteId={s.id} title={w.intro_title ?? ""} body={w.intro_body ?? ""} manage={manage} locale={ctx.locale} />
      <FaqEditor key={`f${s.id}`} ws={ws} widgetId={s.id} initial={w.faq ?? []} manage={manage} locale={ctx.locale} />
    </>
  );
}
