import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, must } from "@/lib/db";
import { audit, done, settingsCtx, str } from "@/lib/settings";
import { purgeWidgetConfig } from "@/lib/widget";
import { mergeTheme } from "@/lib/theme";
import { t } from "@/lib/i18n";
import LogoRow from "./LogoRow";
import ConfirmDialog from "@/components/console/ConfirmDialog";

export const dynamic = "force-dynamic";

const LOGO_TYPES: Record<string, string> = { "image/png": "png", "image/svg+xml": "svg", "image/jpeg": "jpg", "image/webp": "webp" };

export default async function General({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ ok?: string; e?: string }> }) {
  const { ws } = await params;
  const sp = await searchParams;
  const ctx = await settingsCtx(ws, "workspace.settings", "settings");

  async function save(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "workspace.settings", "settings");
    const name = str(f, "name", 80);
    if (!name) redirect(`/console/${ws}/settings?e=1`);
    must(await db().from("workspaces").update({ name }).eq("id", c.workspace.id).select("id").single());
    await purgeWidgetConfig(c.workspace.slug);
    await audit(c, "workspace.settings_updated", "workspace", c.workspace.id, { name });
    done(ws, "");
    redirect(`/console/${ws}/settings?ok=1`);
  }

  // 로고는 테마의 logo.light 와 같은 값이다. 올리거나 빼면 바로 저장한다
  async function setLogo(f: FormData): Promise<{ url?: string | null; error?: string }> {
    "use server";
    const c = await settingsCtx(ws, "workspace.settings", "settings");
    let url: string | null = null;
    if (!f.get("remove")) {
      const file = f.get("file");
      if (!(file instanceof File)) return { error: t(c.locale, "settings.validation.chooseFile") };
      const ext = LOGO_TYPES[file.type];
      if (!ext) return { error: t(c.locale, "settings.validation.logoTypes") };
      if (file.size > 800 * 1024) return { error: t(c.locale, "settings.validation.logoSize") };
      const path = `${c.workspace.id}/logo-light-${Date.now()}.${ext}`;
      const up = await db().storage.from("branding").upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false });
      if (up.error) return { error: t(c.locale, "settings.validation.uploadFailed") };
      url = db().storage.from("branding").getPublicUrl(path).data.publicUrl;
    }
    const cur = must(await db().from("workspaces").select("theme").eq("id", c.workspace.id).single()) as { theme: { logo?: Record<string, unknown> } | null };
    const theme = { ...(cur.theme ?? {}), logo: { ...(cur.theme?.logo ?? {}), light: url } };
    must(await db().from("workspaces").update({ theme }).eq("id", c.workspace.id).select("id").single());
    await purgeWidgetConfig(c.workspace.slug);
    await audit(c, "workspace.theme_updated", "workspace", c.workspace.id, { keys: ["logo"] });
    done(ws, ""); done(ws, "theme");
    revalidatePath(`/console/${ws}`, "layout");
    return { url };
  }

  // 삭제 예약: 이름을 입력해야 하고, deleted_at 을 찍어 30일 동안 내보내기만 되게 한다(30일 뒤 파기 작업이 지운다)
  async function deleteWorkspace(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "workspace.delete", "settings");
    if (str(f, "typed", 200) !== c.workspace.name) redirect(`/console/${ws}/settings?e=name`);
    must(await db().from("workspaces").update({ deleted_at: new Date().toISOString() }).eq("id", c.workspace.id).select("id").single());
    await purgeWidgetConfig(c.workspace.slug);
    await audit(c, "workspace.delete_requested", "workspace", c.workspace.id, {});
    revalidatePath(`/console/${ws}`, "layout");
    redirect(`/console/${ws}/inbox`);
  }

  const T = (key: string, vars?: Record<string, string | number>) => t(ctx.locale, key, vars);
  const theme = mergeTheme(ctx.workspace.theme);

  return (
    <>
      <header className="q-head">
        <div>
          <h1>{T("settings.nav.general")}</h1>
        </div>
      </header>
      {sp.ok && <p className="q-flash" role="status">{T("common.saved")}</p>}
      {sp.e && <p className="q-flash err" role="alert">{sp.e === "1" ? T("settings.general.errorName") : T("settings.general.errorNameOrHours")}</p>}
      <form action={save}>
        <section className="q-sec">
          <h2>{T("settings.general.workspace")}</h2>
          <LogoRow initial={theme.logo?.light ?? null} letter={(theme.name ?? ctx.workspace.name ?? "q").slice(0, 1)} locale={ctx.locale} setLogo={setLogo} />
          <label className="q-frow"><span className="lbl">{T("common.name")}</span>
            <input className="q-input" name="name" defaultValue={ctx.workspace.name} required maxLength={80} style={{ maxWidth: 400 }} />
          </label>
        </section>
        <div className="q-actions q-foot"><button className="q-btn">{T("common.save")}</button></div>
      </form>
      {ctx.can("workspace.export") && (
        <section className="q-sec">
          <h2>{T("settings.privacy.exportTitle")}</h2>
          <span className="q-muted">{T("settings.privacy.exportHint")}</span>
          <div className="q-actions" style={{ display: "flex", gap: 8 }}>
            <a className="q-btn outline" href={`/api/console/${ws}/export`}>{T("settings.privacy.exportJson")}</a>
            <a className="q-btn outline" href={`/api/console/${ws}/export?format=csv`}>{T("settings.privacy.exportCsv")}</a>
          </div>
        </section>
      )}
      {ctx.can("workspace.delete") && (
        <section className="q-sec">
          <h2>{T("settings.privacy.dangerTitle")}</h2>
          <span className="q-muted">{T("settings.privacy.deleteWorkspaceHint")}</span>
          <div className="q-actions">
            <ConfirmDialog locale={ctx.locale} trigger={T("settings.privacy.deleteWorkspace")} title={T("settings.privacy.deleteWorkspaceTitle")} body={T("settings.privacy.deleteWorkspaceBody")}
              confirm={T("settings.privacy.deleteConfirm")} expect={ctx.workspace.name} expectHint={T("settings.privacy.typeName", { name: ctx.workspace.name })} action={deleteWorkspace} />
          </div>
        </section>
      )}
    </>
  );
}
