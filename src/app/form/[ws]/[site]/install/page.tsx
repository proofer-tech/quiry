import { formConsoleTitle } from "@/lib/form-meta";
import SiteIcon from "@/components/console/SiteIcon";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { currentUser, requireAccount } from "@/lib/console-auth";
import { formSites, loadSiteForms, whenKo } from "@/lib/forms-data";
import { siteInstallStatus, whenEn } from "@/lib/install-status";
import { installCode } from "@/lib/install-code";
import { Popover } from "@/components/console/Popover";
import Icon from "@/components/console/Icon";
import InstallChip from "../../../InstallChip";
import { t } from "@/lib/i18n";
import { Code, ModuleStep } from "./InstallSteps";
import "@/styles/q-base.css";
import "../../../form-list.css";
import "./install.css";

export async function generateMetadata({ params }: { params: Promise<{ ws: string; site: string }> }) {
  const p = await params;
  return formConsoleTitle(p.ws, "install", p.site);
}

export const dynamic = "force-dynamic";

// 사이트에 설치(시안 FormInstall): 설치 코드 확인, 설문 모듈 붙이기, 설문 띄우기, 오른쪽 모듈 목록
export default async function Page({ params }: { params: Promise<{ ws: string; site: string }> }) {
  const { ws, site: siteKey } = await params;
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(`/${ws}/${siteKey}/install`)}`);
  const ctx = await requireAccount(ws, undefined, { allowLocked: true });
  const sites = await formSites(ctx);
  const site = sites.find((s) => s.key === siteKey);
  if (!site) { if (sites[0]) redirect(`/${ctx.workspace.slug}/${sites[0].key}/install`); notFound(); }
  const L = ctx.locale;
  const when = (iso: string) => (L === "en" ? whenEn(iso) : whenKo(iso, new Date(), true));
  const base = `/${ctx.workspace.slug}`;
  const st = await siteInstallStatus(ctx, site.id);
  const coreAt = st?.core.seen_at ?? null;
  const chatAt = st?.modules.find((m) => m.name === "chat")?.seen_at ?? null;
  const formAt = st?.modules.find((m) => m.name === "form")?.seen_at ?? null;
  const forms = await loadSiteForms(ctx, site);
  const id = forms.find((f) => f.status === "open")?.id ?? t(L, "form.install.idph");
  const where = site.domain ?? site.name;
  const ai = t(L, "form.install.ai", { id });
  const line = `<!-- ${t(L, "form.install.line")} -->\n${installCode(ctx.workspace.slug, site.key, ["chat", "form"])}`;
  const btn = `<button data-quiry-form="${id}">\n  ${t(L, "form.install.btnLabel")}\n</button>`;
  const open = `Quiry.form.open("${id}", {\n  mode: "modal",\n  values: { email: user.email }\n});`;
  const step3Now = !!formAt;

  return (
    <div className="qf-shell">
      <header className="qf-top">
        <Popover className="qf-sitepick-wrap" summary={<summary className="qf-sitepick" aria-label={t(L, "form.install.pick", { name: site.name })} aria-haspopup="menu">
          <SiteIcon src={site.icon} name={site.name} /><span>{site.name}</span>{site.domain && <small>{site.domain}</small>}<Icon name="down" /></summary>}>
          <div className="qf-menu qf-sites" role="menu">{sites.map((s) => <Link key={s.id} className="qf-menu-item" role="menuitem" aria-current={s.key === site.key ? "page" : undefined} href={`${base}/${s.key}/install`}><SiteIcon src={s.icon} name={s.name} /><span>{s.name}</span>{s.domain && <small>{s.domain}</small>}</Link>)}</div>
        </Popover>
        <InstallChip href={`${base}/${site.key}/install`} ok={!!coreAt && !!formAt} locale={L} here />
      </header>
      <main className="qf-content"><div className="qf-wrap" style={{ gap: 24 }}>
        <header className="qf-head"><div><Link className="qf-back" href={`${base}/${site.key}`}><Icon name="left" />{t(L, "form.install.back")}</Link><h1>{t(L, "form.install.title")}</h1><p className="qf-sub">{t(L, "form.install.sub", { site: site.name, domain: site.domain ? `${L === "en" ? " " : ""}(${site.domain})` : "" })}</p></div></header>
        <div className="qi-g2">
          <ol className="qi-steps">
            <li className={`qi-step ${coreAt ? "done" : "now"}`}>
              <span className="qi-no" aria-label={coreAt ? t(L, "form.install.done") : undefined}>{coreAt ? <Icon name="checkForm" /> : "1"}</span>
              <div className="qi-bd">
                <div className="qi-hd"><h2>{t(L, "form.install.s1.title")}</h2>
                  <span className={`qf-chip ${coreAt ? "ok" : "memo"}`}>{coreAt ? t(L, "form.install.s1.seen", { where, at: when(coreAt) }) : t(L, "form.install.s1.none")}</span>
                  <a className="qf-link qi-end" href={`https://quiry.me/console/${ctx.workspace.slug}/settings/sites/${site.key}/install`}>{t(L, "form.install.s1.view")}</a></div>
                <p className="qf-sub">{t(L, "form.install.s1.sub")}</p>
              </div>
            </li>
            <ModuleStep ai={ai} code={line} seen={!!formAt} no="2" now={!!coreAt} chip={formAt ? t(L, "form.install.s2.seen", { at: when(formAt) }) : t(L, "form.install.s1.none")} locale={L} />
            <li className={`qi-step ${step3Now ? "now" : ""}`}>
              <span className="qi-no">3</span>
              <div className="qi-bd">
                <div className="qi-hd"><h2>{t(L, "form.install.s3.title")}</h2></div>
                <p className="qf-sub">{t(L, "form.install.s3.sub")}</p>
                <div className="qi-two">
                  <div className="qi-opt"><b>{t(L, "form.install.s3.btn")}</b><Code text={btn} locale={L} /></div>
                  <div className="qi-opt"><b>{t(L, "form.install.s3.script")}</b><Code text={open} locale={L} /></div>
                </div>
              </div>
            </li>
          </ol>
          <aside className="qi-side" aria-labelledby="qi-mods">
            <h3 id="qi-mods">{t(L, "form.install.side.title")}</h3>
            <p>{t(L, "form.install.side.body")}</p>
            <div className="qi-mods">
              <div className="qi-mod"><span className={`qf-chip ${chatAt ? "ok" : "memo"}`} style={{ padding: "0 6px" }}>{chatAt ? <Icon name="checkForm" /> : "!"}</span><span className="qi-t"><b>{t(L, "form.install.mod.chat")}</b><small className="qi-mono">data-modules: chat</small></span></div>
              <div className="qi-mod"><span className={`qf-chip ${formAt ? "ok" : "memo"}`} style={{ padding: "0 6px" }}>{formAt ? <Icon name="checkForm" /> : "!"}</span><span className="qi-t"><b>{t(L, "form.install.mod.form")}</b><small className="qi-mono">data-modules: form</small></span></div>
            </div>
            <p>{t(L, "form.install.side.foot")}</p>
          </aside>
        </div>
      </div></main>
    </div>
  );
}
