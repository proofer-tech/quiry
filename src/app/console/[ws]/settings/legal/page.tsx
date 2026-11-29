import { redirect } from "next/navigation";
import { db, must } from "@/lib/db";
import { audit, done, settingsCtx } from "@/lib/settings";
import { DOCS, EDITION, LEGAL, docOn, fmtLegalDate, privacyOn, termsOn } from "@/lib/legal";
import { latestAcceptance, parsePrivacyUrl, readPrivacyUrl } from "@/lib/legal-data";
import { readLegalFile, resolveText } from "@/lib/legal-md";
import { INTL_LOCALE, t } from "@/lib/i18n";
import CopyButton from "../widgets/CopyButton";

export const dynamic = "force-dynamic";

// 설정 > 약관과 개인정보(시안 SettingsLegal). 보기는 모든 멤버, 처리방침 주소 저장은 일반 설정을 바꿀 수 있는 권한만
export default async function Legal({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ ok?: string; e?: string }> }) {
  const { ws } = await params;
  const sp = await searchParams;
  const ctx = await settingsCtx(ws, undefined, "settings/legal");
  if (!privacyOn()) redirect(`/console/${ws}/settings`);
  const L = ctx.locale;
  const T = (k: string, v?: Record<string, string | number>) => t(L, k, v);
  const canEdit = ctx.can("workspace.settings");

  async function save(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "workspace.settings", "settings/legal");
    const url = parsePrivacyUrl(String(f.get("privacy_url") ?? ""));
    if (url === "invalid") redirect(`/console/${ws}/settings/legal?e=url`);
    must(await db().from("workspaces").update({ privacy_url: url }).eq("id", c.workspace.id).select("id").single());
    await audit(c, "workspace.settings_updated", "workspace", c.workspace.id, { privacy_url: url });
    done(ws, "legal");
    redirect(`/console/${ws}/settings/legal?ok=1`);
  }

  const [privacyUrl, acc] = await Promise.all([readPrivacyUrl(ctx.workspace.id), latestAcceptance(ctx.workspace.id, ctx.workspace.owner_account_id)]);
  const when = (iso: string) => new Intl.DateTimeFormat(INTL_LOCALE[L], { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Seoul" }).format(new Date(iso));
  const tbd = (v: string) => (v ? <>{v}</> : <span className="q-chip memo">{T("legal.tbd")}</span>);
  const copy = resolveText(readLegalFile("customer.ko.md"));
  const desc = { terms: "settings.legal.termsDesc", dpa: "settings.legal.dpaDesc", privacy: "settings.legal.privacyDesc" };

  return (
    <>
      <header className="q-head"><div><h1>{T("settings.nav.legal")}</h1></div></header>
      {sp.ok && <p className="q-flash" role="status">{T("common.saved")}</p>}
      {sp.e && <p className="q-flash err" role="alert">{T("settings.legal.errorUrl")}</p>}
      <section className="q-sec first">
        <div className="q-sech"><h2>{T("settings.legal.docsTitle")}</h2><span className="q-chip">{T("settings.legal.editionChip", { date: fmtLegalDate(EDITION.privacy, L) })}</span></div>
        <div className="q-docs">
          {DOCS.map((d) => (
            <div key={d.key} className="q-doc"><b>{T(d.titleKey)}</b><small>{T(desc[d.key])}</small>{docOn(d.key) ? <a className="q-btn outline xs" href={d.path} target="_blank" rel="noopener">{T("settings.legal.view")}</a> : <span className="q-chip memo">{T("settings.legal.soon")}</span>}</div>
          ))}
        </div>
        {termsOn() && <p className="q-muted">{acc ? T("settings.legal.accepted", { name: acc.name, when: when(acc.at) }) : T("settings.legal.notAccepted")}</p>}
      </section>
      <form action={save}>
        <section className="q-sec">
          <h2>{T("settings.legal.policyTitle")}</h2>
          <label className="q-frow top"><span className="lbl">{T("settings.legal.address")}</span>
            <span className="q-field">
              <input className="q-input" type="url" name="privacy_url" defaultValue={privacyUrl ?? ""} placeholder="https://" maxLength={500} readOnly={!canEdit} style={{ maxWidth: 480 }} />
              <span className="q-muted">{canEdit ? T("settings.legal.addressHint") : T("settings.legal.addressReadonly")}</span>
            </span>
          </label>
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
        {canEdit && <div className="q-actions" style={{ paddingTop: 24, borderTop: "var(--q-hair) solid var(--q-line)" }}><button className="q-btn">{T("common.save")}</button></div>}
      </form>
    </>
  );
}
