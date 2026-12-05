import Link from "next/link";
import { consoleTitle } from "@/lib/console-title";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { db } from "@/lib/db";
import { canSite } from "@/lib/site-scope";
import { firstConcreteOrigin, refreshFavicon } from "@/lib/favicon";
import { t } from "@/lib/i18n";
import { audit, done, settingsCtx, str } from "@/lib/settings";

export const dynamic = "force-dynamic";

function origins(raw: string) {
  return [...new Set(raw.split(/[\s,]+/).map((s) => s.trim().replace(/\/+$/, "")).filter((s) => /^https?:\/\/[a-z0-9.*-]+(:\d+)?$/i.test(s)))].slice(0, 30);
}

export const generateMetadata = consoleTitle("settings.nav.addSite", true);

// 사이트 추가. 주소 키와 이름과 허용 도메인으로 만들고 만든 사이트의 기본 탭으로 간다
export default async function NewSite({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ e?: string }> }) {
  const { ws } = await params;
  const sp = await searchParams;
  const ctx = await settingsCtx(ws, "site.manage", "settings/sites/new");
  if (!(await canSite(ctx, "site.manage", null))) redirect("/console/forbidden");

  async function create(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "site.manage", "settings/sites/new");
    if (!(await canSite(c, "site.manage", null))) redirect("/console/forbidden");
    const key = str(f, "key", 40).toLowerCase(), name = str(f, "name", 60);
    const back = (e: string) => `/console/${ws}/settings/sites/new?e=${e}`;
    if (!/^[a-z0-9-]{2,40}$/.test(key) || key === "new") redirect(back("key"));
    if (!name) redirect(back("name"));
    const list = origins(str(f, "origins", 2000));
    const r = await db().from("widgets").insert({ workspace_id: c.workspace.id, key, name, allowed_origins: list }).select("id").single();
    if (r.error) redirect(back("dup"));
    const id = r.data!.id as string;
    await audit(c, "widget.created", "widget", id, { key, name });
    const o1 = firstConcreteOrigin(list);
    if (o1) after(() => refreshFavicon({ id }, o1, true));
    done(ws, "");
    redirect(`/console/${ws}/settings/sites/${key}`);
  }

  const T = (k: string) => t(ctx.locale, k);
  const err = sp.e ? ({ key: T("settings.site.errorKey"), name: T("settings.site.errorName"), dup: T("settings.site.errorDup") } as Record<string, string>)[sp.e] ?? T("common.retryFailed") : null;
  return (
    <>
      <header className="q-head"><div><h1>{T("settings.site.addTitle")}</h1></div></header>
      {err && <p className="q-flash err" role="alert">{err}</p>}
      <form action={create}>
        <section className="q-sec first">
          <label className="q-frow"><span className="lbl">{T("settings.widgets.key")}</span><input className="q-input" name="key" placeholder="new-site" required maxLength={40} style={{ maxWidth: 400 }} /></label>
          <label className="q-frow"><span className="lbl">{T("common.name")}</span><input className="q-input" name="name" placeholder={T("settings.widgets.namePlaceholder")} required maxLength={60} style={{ maxWidth: 400 }} /></label>
          <label className="q-frow top"><span className="lbl">{T("settings.widgets.allowedDomains")}</span><textarea className="q-textarea mono" name="origins" placeholder="https://example.com" /></label>
        </section>
        <div className="q-actions q-foot">
          <button className="q-btn">{T("common.add")}</button>
          <Link href={`/console/${ws}/settings`} className="q-btn ghost">{T("common.cancel")}</Link>
        </div>
      </form>
    </>
  );
}
