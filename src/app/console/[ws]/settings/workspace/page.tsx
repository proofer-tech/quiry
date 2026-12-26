import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { consoleTitle } from "@/lib/console-title";
import { db, must } from "@/lib/db";
import { audit, done, settingsCtx, str } from "@/lib/settings";
import { purgeWidgetConfig } from "@/lib/widget";
import { storeLogo } from "@/lib/workspace-logo";
import { mergeTheme } from "@/lib/theme";
import { t } from "@/lib/i18n";
import { SETTINGS_APPS } from "@/lib/settings-apps";
import ConfirmDialog from "@/components/console/ConfirmDialog";
import LogoRow from "../LogoRow";
import ExportApps from "./ExportApps";
import { hasFeature } from "@/lib/plan-table";
import { planPath } from "@/lib/base-url";
import { deleteCardsOf } from "@/lib/payapp-card";

export const dynamic = "force-dynamic";
export const generateMetadata = consoleTitle("settings.nav.workspace", true);

// 워크스페이스 설정: 로고와 이름, 앱을 골라 데이터 내보내기, 삭제 예약. 응대 표시와 운영 시간은 앱 설정 쪽이 맡는다
export default async function Workspace({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ ok?: string; e?: string }> }) {
  const { ws } = await params;
  const sp = await searchParams;
  const ctx = await settingsCtx(ws, "workspace.settings", "settings/workspace");
  const here = `/console/${ws}/settings/workspace`;

  async function save(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "workspace.settings", "settings/workspace");
    const name = str(f, "name", 80);
    if (!name) redirect(`${here}?e=1`);
    must(await db().from("workspaces").update({ name }).eq("id", c.workspace.id).select("id").single());
    await purgeWidgetConfig(c.workspace.slug);
    await audit(c, "workspace.settings_updated", "workspace", c.workspace.id, { name, keys: [] });
    done(ws, "");
    redirect(`${here}?ok=1`);
  }

  async function setLogo(f: FormData): Promise<{ url?: string | null; error?: string }> {
    "use server";
    const c = await settingsCtx(ws, "workspace.settings", "settings/workspace");
    let file = null;
    if (!f.get("remove")) {
      const x = f.get("file");
      if (!(x instanceof File)) return { error: t(c.locale, "settings.validation.chooseFile") };
      file = { type: x.type, size: x.size, bytes: async () => Buffer.from(await x.arrayBuffer()) };
    }
    const { url, error } = await storeLogo(c.workspace, c.locale, file);
    if (error) return { error };
    await audit(c, "workspace.theme_updated", "workspace", c.workspace.id, { keys: ["logo"] });
    done(ws, ""); done(ws, "theme");
    revalidatePath(`/console/${ws}`, "layout");
    return { url };
  }

  // 삭제 예약: 이름을 입력해야 하고, deleted_at 을 찍어 30일 동안 내보내기만 되게 한다(30일 뒤 파기 작업이 지운다)
  async function deleteWorkspace(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "workspace.delete", "settings/workspace");
    if (str(f, "typed", 200) !== c.workspace.name) redirect(`${here}?e=name`);
    must(await db().from("workspaces").update({ deleted_at: new Date().toISOString() }).eq("id", c.workspace.id).select("id").single());
    await purgeWidgetConfig(c.workspace.slug);
    await deleteCardsOf(c.workspace.id);
    await audit(c, "workspace.delete_requested", "workspace", c.workspace.id, {});
    revalidatePath(`/console/${ws}`, "layout");
    redirect(`/console/${ws}/inbox`);
  }

  const T = (key: string, vars?: Record<string, string | number>) => t(ctx.locale, key, vars);
  const theme = mergeTheme(ctx.workspace.theme);
  return (
    <>
      <header className="q-head"><div><h1>{T("settings.nav.workspace")}</h1><p className="q-muted" style={{ marginTop: 6 }}>{T("settings.workspace.sub")}</p></div></header>
      {sp.ok && <p className="q-flash" role="status">{T("common.saved")}</p>}
      {sp.e && <p className="q-flash err" role="alert">{sp.e === "1" ? T("settings.general.errorName") : T("settings.privacy.nameMismatch")}</p>}
      <form action={save}>
        <section className="q-sec">
          <h2>{T("settings.general.workspace")}</h2>
          <LogoRow initial={theme.logo?.light ?? null} letter={(theme.name ?? ctx.workspace.name ?? "q").slice(0, 1)} locale={ctx.locale} setLogo={setLogo} />
          <label className="q-frow"><span className="lbl">{T("common.name")}</span>
            <input className="q-input" name="name" defaultValue={ctx.workspace.name} required maxLength={80} style={{ maxWidth: 400 }} />
          </label>
        </section>
        <div className="q-actions q-foot" style={{ marginBottom: 24 }}><button className="q-btn">{T("common.save")}</button></div>
      </form>
      {ctx.can("workspace.export") && (
        <section className="q-sec">
          <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>{T("settings.privacy.exportTitle")}{!hasFeature(ctx.workspace, "bulk_export") && <span className="q-chip brand">Business</span>}</h2>
          <span className="q-muted">{hasFeature(ctx.workspace, "bulk_export") ? T("settings.workspace.exportHint") : T("settings.workspace.exportLockedLead")}</span>
          {!hasFeature(ctx.workspace, "bulk_export") ? (
            <>
              <div role="group" aria-label={T("settings.workspace.exportApps")} style={{ display: "flex", flexWrap: "wrap", gap: "8px 20px" }}>
                {SETTINGS_APPS.filter((a) => a !== "family" && a !== "term").map((a) => <label key={a} className="q-check" style={{ opacity: 0.55, cursor: "default" }}><input type="checkbox" checked disabled readOnly /> {T(`settings.workspace.app.${a}`)}</label>)}
              </div>
              <div className="q-actions"><button type="button" className="q-btn outline" disabled title={T("settings.workspace.exportLockedTip")}>{T("settings.workspace.exportLockedGo")}</button><a className="q-btn" href={planPath(ws, "export")}>{T("settings.privacy.exportUpgrade")}</a></div>
              <span className="q-muted">{T("settings.workspace.exportLockedCsv")}</span>
            </>
          ) : <ExportApps ws={ws} name={ctx.workspace.name} apps={SETTINGS_APPS.filter((a) => a !== "family").map((a) => ({ id: a, label: T(`settings.workspace.app.${a}`) }))}
            label={T("settings.workspace.exportGo")} groupLabel={T("settings.workspace.exportApps")} />}
        </section>
      )}
      {ctx.can("workspace.delete") && (
        <section className="q-sec">
          <h2>{T("settings.privacy.deleteWorkspace")}</h2>
          <span className="q-muted">{T("settings.workspace.deleteHint")}</span>
          <div className="q-actions">
            <ConfirmDialog locale={ctx.locale} trigger={T("settings.privacy.deleteWorkspace")} title={T("settings.privacy.deleteWorkspaceTitle")} body={T("settings.privacy.deleteWorkspaceBody")}
              confirm={T("settings.privacy.deleteConfirm")} expect={ctx.workspace.name} expectHint={T("settings.privacy.typeName", { name: ctx.workspace.name })} action={deleteWorkspace} />
          </div>
        </section>
      )}
    </>
  );
}
