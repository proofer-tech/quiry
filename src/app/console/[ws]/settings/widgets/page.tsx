import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { db, must } from "@/lib/db";
import { firstConcreteOrigin, refreshFavicon } from "@/lib/favicon";
import SiteIcon from "@/components/console/SiteIcon";
import CopyButton from "./CopyButton";
import FaqEditor from "./FaqEditor";
import { t, tn } from "@/lib/i18n";
import { audit, done, newSecret, settingsCtx, str } from "@/lib/settings";
import { baseUrl } from "@/lib/base-url";

export const dynamic = "force-dynamic";

// 서버 액션은 함수를 클로저로 잡을 수 없어 모듈 수준에 둔다
const backTo = (ws: string, q: string) => `/console/${ws}/settings/widgets?${q}`;

type W = { id: string; key: string; name: string; allowed_origins: string[]; favicon: string | null; theme_override: Record<string, unknown>; identity_secret: string; created_at: string; faq: { q: string; a: string }[] };
const BASE = baseUrl();

function origins(raw: string) {
  return [...new Set(raw.split(/[\s,]+/).map((s) => s.trim().replace(/\/+$/, "")).filter((s) => /^https?:\/\/[a-z0-9.*-]+(:\d+)?$/i.test(s)))].slice(0, 30);
}

export default async function Widgets({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ w?: string; ok?: string; e?: string; add?: string }> }) {
  const { ws } = await params;
  const sp = await searchParams;
  const ctx = await settingsCtx(ws, "widget.read", "settings/widgets");
  const manage = ctx.can("widget.manage");
  const list = must(await db().from("widgets").select("id,key,name,allowed_origins,favicon,theme_override,identity_secret,created_at,faq")
    .eq("workspace_id", ctx.workspace.id).order("created_at")) as W[];
  const cur = list.find((w) => w.key === sp.w) ?? list[0];

  async function create(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "widget.manage", "settings/widgets");
    const key = str(f, "key", 40).toLowerCase(), name = str(f, "name", 80);
    if (!/^[a-z0-9-]{2,40}$/.test(key) || !name) redirect(backTo(ws, "e=key"));
    const r = await db().from("widgets").insert({ workspace_id: c.workspace.id, key, name, allowed_origins: origins(str(f, "origins", 2000)) }).select("id").single();
    if (r.error) redirect(backTo(ws, "e=dup"));
    await audit(c, "widget.created", "widget", r.data!.id, { key, name });
    const o1 = firstConcreteOrigin(origins(str(f, "origins", 2000)));
    if (o1) { const id1 = r.data!.id as string; after(() => refreshFavicon({ id: id1 }, o1, true)); }
    done(ws, "widgets");
    redirect(backTo(ws, `w=${key}&ok=1`));
  }

  async function save(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "widget.manage", "settings/widgets");
    const id = str(f, "id", 40), key = str(f, "key", 40);
    let override: Record<string, unknown> = {};
    const raw = str(f, "theme_override", 8000);
    if (raw) {
      try { override = JSON.parse(raw); } catch { redirect(backTo(ws, `w=${key}&e=json`)); }
      if (!override || typeof override !== "object" || Array.isArray(override)) redirect(backTo(ws, `w=${key}&e=json`));
    }
    must(await db().from("widgets").update({ name: str(f, "name", 80), allowed_origins: origins(str(f, "origins", 2000)), theme_override: override })
      .eq("id", id).eq("workspace_id", c.workspace.id).select("id").single());
    await audit(c, "widget.updated", "widget", id, { key });
    // 허용 도메인이 바뀌었을 수 있으니 파비콘을 다시 받는다
    const o2 = firstConcreteOrigin(origins(str(f, "origins", 2000)));
    if (o2) after(() => refreshFavicon({ id }, o2, true));
    done(ws, "widgets");
    redirect(backTo(ws, `w=${key}&ok=1`));
  }

  async function rotate(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "widget.manage", "settings/widgets");
    const id = str(f, "id", 40), key = str(f, "key", 40);
    must(await db().from("widgets").update({ identity_secret: newSecret() }).eq("id", id).eq("workspace_id", c.workspace.id).select("id").single());
    await audit(c, "widget.secret_rotated", "widget", id, { key });
    done(ws, "widgets");
    redirect(backTo(ws, `w=${key}&ok=rotated`));
  }

  const stub = `<script>window.Quiry=window.Quiry||{q:[]};["open","close","identify","onReady","onError","onUnread"].forEach(function(m){Quiry[m]=Quiry[m]||function(){Quiry.q.push([m,arguments])}});</script>`;

  const installCode = cur ? `${stub}\n<script src="${BASE}/w.js" data-workspace="${ws}" data-widget="${cur.key}" async></script>` : "";

  const T = (key: string, vars?: Record<string, string | number>) => t(ctx.locale, key, vars);
  const msg = sp.ok === "rotated" ? T("settings.widgets.secretRotated") : sp.ok === "1" ? T("common.saved") : null;
  const errMsg = sp.e ? (({ key: T("settings.widgets.errorKey"), dup: T("settings.widgets.errorDuplicate"), json: T("settings.widgets.errorJson") } as Record<string, string>)[sp.e] ?? T("common.retryFailed")) : null;

  return (
    <>
      <header className="q-head">
        <div>
          <h1>{T("settings.nav.widgets")}</h1>
        </div>
        {manage && <Link href={backTo(ws, "add=1")} className="q-btn outline"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>{T("settings.widgets.add")}</Link>}
      </header>
      {msg && <p className="q-flash" role="status">{msg}</p>}
      {errMsg && <p className="q-flash err" role="alert">{errMsg}</p>}

      <div className="q-split" style={{ paddingTop: msg || errMsg ? 16 : 0 }}>
        <nav className="q-glist" aria-label={T("settings.widgets.listLabel")}>
          {list.map((w) => (
            <Link key={w.id} href={backTo(ws, `w=${w.key}`)} className="q-gitem" aria-current={w.id === cur?.id ? "true" : undefined}>
              <b className="q-gitem-title"><SiteIcon src={w.favicon} name={w.name} />{w.name}</b><small>{w.key} · {tn(ctx.locale, "settings.widgets.domainCount", w.allowed_origins.length)}</small>
            </Link>
          ))}
          {list.length === 0 && <p className="q-muted">{T("settings.widgets.empty")}</p>}
        </nav>

        <div style={{ flex: "1 1 480px", minWidth: 0 }}>
          {cur && (
            <>
              <section className="q-sec" style={{ borderTop: 0, paddingTop: 0 }}>
                <div className="q-sech"><h2>{T("settings.widgets.installCode")}</h2><CopyButton className="q-btn outline xs" label={T("settings.widgets.copyCode")} locale={ctx.locale} text={installCode} /></div>
                <code className="q-code">{installCode}</code>
                <p className="q-muted">{T("settings.widgets.pageUrl")} <a className="q-link" href={`${BASE}/w/${ws}/${cur.key}`} target="_blank" rel="noreferrer">{`${BASE}/w/${ws}/${cur.key}`}</a></p>
              </section>

              <form key={cur.id} action={save} className="q-sec">
                <h2>{T("settings.nav.title")}</h2>
                <input type="hidden" name="id" value={cur.id} /><input type="hidden" name="key" value={cur.key} />
                <label className="q-frow"><span className="lbl">{T("common.name")}</span><input className="q-input" name="name" defaultValue={cur.name} disabled={!manage} /></label>
                <label className="q-frow top"><span className="lbl">{T("settings.widgets.allowedDomains")}</span>
                  <span className="q-field">
                    <textarea className="q-textarea mono" name="origins" defaultValue={cur.allowed_origins.join("\n")} disabled={!manage} />
                  </span>
                </label>
                <label className="q-frow top"><span className="lbl">{T("settings.widgets.themeOverride")}</span>
                  <span className="q-field">
                    <textarea className="q-textarea mono" name="theme_override" placeholder={`{"color": {"primary": "#45AF66"} }`} defaultValue={Object.keys(cur.theme_override ?? {}).length ? JSON.stringify(cur.theme_override, null, 2) : ""} disabled={!manage} />
                  </span>
                </label>
                {manage && <div className="q-actions"><button className="q-btn">{T("common.save")}</button></div>}
              </form>

              <FaqEditor key={cur.id} ws={ws} widgetId={cur.id} initial={cur.faq ?? []} manage={manage} locale={ctx.locale} />

              {manage && (
                <section className="q-sec">
                  <h2>{T("settings.widgets.identityTitle")}</h2>
                  <div className="q-field"><span style={{ fontWeight: 400 }}>{T("settings.widgets.signingSecret")}</span>
                    <div className="q-frow-ctl" style={{ flexWrap: "nowrap", alignItems: "stretch" }}>
                      <code className="q-code" style={{ flex: 1, minWidth: 0 }}>{cur.identity_secret}</code>
                      <CopyButton label={T("common.copy")} locale={ctx.locale} text={cur.identity_secret} />
                    </div>
                  </div>
                  <div className="q-field"><span style={{ fontWeight: 400 }}>{T("settings.widgets.nodeExample")}</span>
                    <code className="q-code">{`import { createHmac } from "node:crypto";\nconst hash = createHmac("sha256", process.env.QUIRY_IDENTITY_SECRET).update(String(user.id)).digest("hex");\n${T("settings.widgets.codeBrowserComment")}`}</code>
                  </div>
                  <form key={cur.id} action={rotate} className="q-actions">
                    <input type="hidden" name="id" value={cur.id} /><input type="hidden" name="key" value={cur.key} />
                    <button className="q-btn danger">{T("settings.widgets.rotateSecret")}</button>
                    <span className="q-muted">{T("settings.widgets.rotateHint")}</span>
                  </form>
                </section>
              )}
            </>
          )}

          {manage && sp.add && (
            <form action={create} className="q-sec">
              <h2>{T("settings.widgets.add")}</h2>
              <label className="q-frow"><span className="lbl">{T("settings.widgets.key")}</span><input className="q-input" name="key" placeholder="new-site" required /></label>
              <label className="q-frow"><span className="lbl">{T("common.name")}</span><input className="q-input" name="name" placeholder={T("settings.widgets.namePlaceholder")} required /></label>
              <label className="q-frow top"><span className="lbl">{T("settings.widgets.allowedDomains")}</span><textarea className="q-textarea mono" name="origins" placeholder="https://example.com" /></label>
              <div className="q-actions"><button className="q-btn">{T("common.add")}</button><Link href={backTo(ws, cur ? `w=${cur.key}` : "")} className="q-btn ghost">{T("common.cancel")}</Link></div>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
