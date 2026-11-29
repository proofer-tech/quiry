import { revalidatePath } from "next/cache";
import { requireAccount, type ConsoleCtx } from "@/lib/console-auth";
import { EDITION, LEGAL, fmtLegalDate, legalDraft } from "@/lib/legal";
import { acceptConsent, needsConsentNotice } from "@/lib/legal-data";
import { t } from "@/lib/i18n";

// 시행일 뒤 처음 콘솔에 들어온 기존 계정에게 받은 문의함 위에 한 번 띄우는 안내. 동의하면 기록하고 다시 띄우지 않는다
export default async function LegalNotice({ ctx }: { ctx: ConsoleCtx }) {
  if (legalDraft() || !(await needsConsentNotice(ctx.account.id))) return null;
  const ws = ctx.workspace.slug;
  async function agree() {
    "use server";
    const c = await requireAccount(ws, `/console/${ws}/inbox`);
    await acceptConsent(c.account.id, c.workspace.id);
    revalidatePath(`/console/${ws}`, "layout");
  }
  const L = ctx.locale;
  return (
    <section className="q-legal-notice" role="region" aria-label={t(L, "console.legal.label")}>
      <span>{t(L, "console.legal.notice", { date: fmtLegalDate(LEGAL.effectiveDate, L) })}</span>
      <form action={agree}>
        <a className="q-btn outline xs" href="/terms" target="_blank" rel="noopener">{t(L, "console.legal.view")}</a>
        <button className="q-btn xs">{t(L, "console.legal.agree")}</button>
      </form>
    </section>
  );
}
