import { redirect } from "next/navigation";
import { consoleTitle } from "@/lib/console-title";
import { settingsCtx } from "@/lib/settings";
import { DOCS, LEGAL, fmtLegalDate } from "@/lib/legal";
import { legalNowForScreen } from "@/lib/legal-data-public";
import { latestAcceptance } from "@/lib/legal-data";
import { readLegalFile, resolveText } from "@/lib/legal-md";
import { INTL_LOCALE, t } from "@/lib/i18n";
import CopyButton from "../widgets/CopyButton";

export const dynamic = "force-dynamic";

export const generateMetadata = consoleTitle("settings.nav.legal", true);

// 설정 > 약관과 개인정보(시안 SettingsLegal). 보기는 모든 멤버. 우리 처리방침 주소는 사이트 기본 탭이 맡는다
export default async function Legal({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await settingsCtx(ws, undefined, "settings/legal");
  const now = await legalNowForScreen(); // null = 판정 실패. 판 날짜와 동의 현황만 빼고 연다
  if (now && !now.privacy) redirect(`/console/${ws}/settings`);
  const L = ctx.locale;
  const T = (k: string, v?: Record<string, string | number>) => t(L, k, v);

  const acc = now && await latestAcceptance(ctx.workspace.id, ctx.workspace.owner_account_id);
  const when = (iso: string) => new Intl.DateTimeFormat(INTL_LOCALE[L], { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Seoul" }).format(new Date(iso));
  const tbd = (v: string) => (v ? <>{v}</> : <span className="q-chip memo">{T("legal.tbd")}</span>);
  const copy = resolveText(readLegalFile("customer.ko.md"));
  const desc = { terms: "settings.legal.termsDesc", dpa: "settings.legal.dpaDesc", privacy: "settings.legal.privacyDesc" };

  return (
    <>
      <header className="q-head"><div><h1>{T("settings.nav.legal")}</h1></div></header>
      <section className="q-sec first">
        <div className="q-sech"><h2>{T("settings.legal.docsTitle")}</h2>{now?.privacy && <span className="q-chip">{T("settings.legal.editionChip", { date: fmtLegalDate(now.privacy.date, L) })}</span>}</div>
        <div className="q-docs">
          {DOCS.map((d) => (
            <div key={d.key} className="q-doc"><b>{T(d.titleKey)}</b><small>{T(desc[d.key])}</small>{!now || now[d.key] ? <a className="q-btn outline xs" href={d.path} target="_blank" rel="noopener">{T("settings.legal.view")}</a> : <span className="q-chip memo">{T("settings.legal.soon")}</span>}</div>
          ))}
        </div>
        {now?.terms && <p className="q-muted">{acc ? T("settings.legal.accepted", { name: acc.name, when: when(acc.at) }) : T("settings.legal.notAccepted")}</p>}
      </section>
      <section className="q-sec">
        <div className="q-sech"><h2>{T("settings.legal.snipTitle")}</h2><CopyButton text={copy} label={T("settings.legal.copyAll")} locale={L} className="q-btn outline xs" /></div>
        <p className="q-muted">{T("settings.legal.snipIntro")}</p>
        <div className="q-snip">
          <h3>{T("settings.legal.delegateTitle")}</h3>
          <div className="q-table-wrap"><table className="q-table">
            <thead><tr><th>{T("settings.legal.colTrustee")}</th><th>{T("settings.legal.colTask")}</th></tr></thead>
            <tbody>
              <tr><td>{T("settings.legal.rowProofer")}</td><td>{T("settings.legal.rowProoferTask")}</td></tr>
              <tr><td>{tbd(LEGAL.smsVendor)}{T("settings.legal.rowSmsNote")}</td><td>{T("settings.legal.rowSmsTask")}</td></tr>
            </tbody>
          </table></div>
          <h3>{T("settings.legal.abroadTitle")}</h3>
          <div className="q-table-wrap"><table className="q-table">
            <thead><tr><th>{T("settings.legal.colTo")}</th><th>{T("settings.legal.colCountry")}</th><th>{T("settings.legal.colItems")}</th><th>{T("settings.legal.colPurpose")}</th></tr></thead>
            <tbody>
              <tr><td>Supabase, Inc.<br /><span className="q-muted">privacy@supabase.com</span></td><td>{T("settings.legal.rowSupabaseCountry")}</td><td>{T("settings.legal.rowSupabaseItems")}</td><td>{T("settings.legal.rowSupabasePurpose")}</td></tr>
              <tr><td>Vercel Inc.<br /><span className="q-muted">privacy@vercel.com</span></td><td>{T("settings.legal.rowVercelCountry")}</td><td>{T("settings.legal.rowVercelItems")}</td><td>{T("settings.legal.rowVercelPurpose")}</td></tr>
              <tr><td>Plus Five Five, Inc.<br /><span className="q-muted">Resend</span></td><td>{T("settings.legal.rowUS")}</td><td>{T("settings.legal.rowResendItems")}</td><td>{T("settings.legal.rowResendPurpose")}</td></tr>
            </tbody>
          </table></div>
          <p className="q-muted">{T("settings.legal.snipNote")}</p>
        </div>
      </section>
    </>
  );
}
