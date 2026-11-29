import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import { db, must } from "@/lib/db";
import { requireAccount } from "@/lib/console-auth";
import { canSite } from "@/lib/site-scope";
import { siteOp } from "@/lib/site-ops";
import { visibleSites } from "@/lib/settings/sites";
import { firstConcreteOrigin, refreshFavicon } from "@/lib/favicon";
import { baseUrl } from "@/lib/base-url";
import { t } from "@/lib/i18n";
import { done } from "@/lib/settings";
import PageAddress from "./PageAddress";
import CopyButton from "../../../widgets/CopyButton";

export const dynamic = "force-dynamic";

// 사이트 > 설치: 설치 코드, 허용 도메인, 로그인 사이트 연결. 저장은 사이트 범위 op(site-origins, site-identity-rotate)가 권한(site.manage)을 확인한다
export default async function InstallTab({ params, searchParams }: { params: Promise<{ ws: string; site: string }>; searchParams: Promise<{ ok?: string; e?: string }> }) {
  const { ws, site } = await params;
  const sp = await searchParams;
  const here = `/console/${ws}/settings/sites/${site}/install`;
  const ctx = await requireAccount(ws, here);
  const s = (await visibleSites(ctx)).find((x) => x.key === site);
  if (!s) notFound();
  const w = must(await db().from("widgets").select("allowed_origins,identity_secret,page_slug,app_listed").eq("id", s.id).eq("workspace_id", ctx.workspace.id).single()) as { allowed_origins: string[]; identity_secret: string; page_slug: string | null; app_listed: boolean };
  const manage = await canSite(ctx, "site.manage", s.id);
  const T = (k: string) => t(ctx.locale, k);

  async function saveOrigins(f: FormData) {
    "use server";
    const c = await requireAccount(ws, here);
    const raw = String(f.get("origins") ?? "").slice(0, 2000);
    const r = await siteOp(c, "site-origins", { site_id: s!.id, allowed_origins: raw });
    if (r?.status !== 200) redirect(`${here}?e=1`);
    const o = firstConcreteOrigin(raw.split(/[\s,]+/).filter(Boolean)); // 허용 도메인이 바뀌었을 수 있으니 파비콘을 다시 받는다
    if (o) after(() => refreshFavicon({ id: s!.id }, o, true));
    done(ws, `sites/${site}/install`);
    redirect(`${here}?ok=1`);
  }

  async function savePage(f: FormData) {
    "use server";
    const c = await requireAccount(ws, here);
    const r = await siteOp(c, "site-page", { site_id: s!.id, page_slug: String(f.get("page_slug") ?? "").slice(0, 60), app_listed: f.get("app_listed") === "on" });
    if (r?.status === 409) redirect(`${here}?e=slug`);
    if (r?.status === 400) redirect(`${here}?e=slugbad`);
    if (r?.status !== 200) redirect(`${here}?e=1`);
    done(ws, `sites/${site}/install`);
    redirect(`${here}?ok=1`);
  }

  async function rotate() {
    "use server";
    const c = await requireAccount(ws, here);
    const r = await siteOp(c, "site-identity-rotate", { site_id: s!.id });
    if (r?.status !== 200) redirect(`${here}?e=1`);
    done(ws, `sites/${site}/install`);
    redirect(`${here}?ok=rotated`);
  }

  const BASE = baseUrl();
  const stub = `<script>window.Quiry=window.Quiry||{q:[]};["open","close","identify","onReady","onError","onUnread"].forEach(function(m){Quiry[m]=Quiry[m]||function(){Quiry.q.push([m,arguments])}});</script>`;
  const installCode = `${stub}\n<script src="${BASE}/w.js" data-workspace="${ws}" data-widget="${site}" async></script>`;
  const msg = sp.ok === "rotated" ? T("settings.widgets.secretRotated") : sp.ok === "1" ? T("common.saved") : null;

  return (
    <div style={{ maxWidth: 760, minWidth: 0 }}>
      {msg && <p className="q-flash" role="status">{msg}</p>}
      {sp.e && <p className="q-flash err" role="alert">{sp.e === "slug" ? T("settings.widgets.slugTaken") : sp.e === "slugbad" ? T("settings.widgets.slugBad") : T("common.retryFailed")}</p>}
      <section className="q-sec" style={{ borderTop: 0, paddingTop: 0 }}>
        <div className="q-sech"><h2>{T("settings.widgets.installCode")}</h2><CopyButton className="q-btn outline xs" label={T("settings.widgets.copyCode")} locale={ctx.locale} text={installCode} /></div>
        <code className="q-code">{installCode}</code>
        <p className="q-muted">{T("settings.widgets.pageUrl")} <a className="q-link" href={`${BASE}/w/${ws}/${site}`} target="_blank" rel="noreferrer">{`${BASE}/w/${ws}/${site}`}</a></p>
      </section>

      <form action={savePage} className="q-sec">
        <div className="q-sech"><h2>{T("settings.widgets.contactPage")}</h2>{w.page_slug && <span className="q-chip success dot">{T("settings.widgets.contactPageLive")}</span>}</div>
        <div className="q-frow"><label className="lbl" htmlFor="cp-slug">{T("settings.widgets.slugLabel")}</label>
          <PageAddress slug={w.page_slug ?? ""} origin={BASE} locale={ctx.locale} disabled={!manage} />
        </div>
        <div className="q-frow top"><span className="lbl">{T("settings.widgets.appLabel")}</span>
          <label className="q-check"><input type="checkbox" name="app_listed" defaultChecked={w.app_listed} disabled={!manage} />{T("settings.widgets.appListed")}</label>
        </div>
        {manage && <div className="q-actions"><button className="q-btn">{T("common.save")}</button>{w.page_slug && <a className="q-link end" href={`${BASE}/c/${w.page_slug}`} target="_blank" rel="noreferrer">{T("settings.widgets.pagePreview")}</a>}</div>}
      </form>

      <form action={saveOrigins} className="q-sec">
        <h2>{T("settings.widgets.allowedDomains")}</h2>
        <label className="q-field"><span className="sr-only">{T("settings.widgets.allowedDomains")}</span>
          <textarea className="q-textarea mono" name="origins" style={{ minHeight: 72 }} defaultValue={w.allowed_origins.join("\n")} disabled={!manage} />
        </label>
        {manage && <div className="q-actions"><button className="q-btn">{T("common.save")}</button></div>}
      </form>

      {manage && (
        <section className="q-sec">
          <h2>{T("settings.widgets.identityTitle")}</h2>
          <div className="q-field"><span style={{ fontWeight: 400 }}>{T("settings.widgets.signingSecret")}</span>
            <div className="q-frow-ctl" style={{ flexWrap: "nowrap", alignItems: "stretch" }}>
              <code className="q-code" style={{ flex: 1, minWidth: 0 }}>{w.identity_secret}</code>
              <CopyButton label={T("common.copy")} locale={ctx.locale} text={w.identity_secret} />
            </div>
          </div>
          <div className="q-field"><span style={{ fontWeight: 400 }}>{T("settings.widgets.nodeExample")}</span>
            <code className="q-code">{`import { createHmac } from "node:crypto";\nconst hash = createHmac("sha256", process.env.QUIRY_IDENTITY_SECRET).update(String(user.id)).digest("hex");\n${T("settings.widgets.codeBrowserComment")}`}</code>
          </div>
          <form action={rotate} className="q-actions">
            <button className="q-btn danger">{T("settings.widgets.rotateSecret")}</button>
            <span className="q-muted">{T("settings.widgets.rotateHint")}</span>
          </form>
        </section>
      )}
    </div>
  );
}
