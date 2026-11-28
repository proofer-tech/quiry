import { db, must } from "@/lib/db";
import { audit, done, settingsCtx } from "@/lib/settings";
import { sanitizeTheme } from "@/lib/settings/theme-validate";
import { t } from "@/lib/i18n";
import { mergeTheme, type Theme } from "@/lib/theme";
import ThemeEditor from "./ThemeEditor";

export const dynamic = "force-dynamic";

const LOGO_TYPES: Record<string, string> = { "image/png": "png", "image/svg+xml": "svg", "image/jpeg": "jpg", "image/webp": "webp" };

export default async function ThemePage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await settingsCtx(ws, "theme.manage", "settings/theme");

  async function saveTheme(raw: string): Promise<{ ok: boolean; errors?: string[] }> {
    "use server";
    const c = await settingsCtx(ws, "theme.manage", "settings/theme");
    let parsed: unknown;
    try { parsed = JSON.parse(raw); } catch { return { ok: false, errors: [t(c.locale, "settings.validation.themeFormat")] }; }
    const { theme, errors } = sanitizeTheme(parsed, c.locale);
    if (errors.length) return { ok: false, errors };
    must(await db().from("workspaces").update({ theme }).eq("id", c.workspace.id).select("id").single());
    await audit(c, "workspace.theme_updated", "workspace", c.workspace.id, { keys: Object.keys(theme) });
    done(ws, "theme");
    return { ok: true };
  }

  async function uploadLogo(f: FormData): Promise<{ url?: string; error?: string }> {
    "use server";
    const c = await settingsCtx(ws, "theme.manage", "settings/theme");
    const file = f.get("file");
    const kind = String(f.get("kind")) === "dark" ? "dark" : "light";
    if (!(file instanceof File)) return { error: t(c.locale, "settings.validation.chooseFile") };
    const ext = LOGO_TYPES[file.type];
    if (!ext) return { error: t(c.locale, "settings.validation.logoTypes") };
    if (file.size > 800 * 1024) return { error: t(c.locale, "settings.validation.logoSize") };
    const path = `${c.workspace.id}/logo-${kind}-${Date.now()}.${ext}`;
    const up = await db().storage.from("branding").upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false });
    if (up.error) return { error: t(c.locale, "settings.validation.uploadFailed") };
    return { url: db().storage.from("branding").getPublicUrl(path).data.publicUrl };
  }

  const first = await db().from("widgets").select("key").eq("workspace_id", ctx.workspace.id).order("created_at").limit(1).maybeSingle();
  const preview = first.data?.key ? { ws, widget: first.data.key as string } : null;

  return (
    <>
      <header className="q-head">
        <div>
          <h1>{t(ctx.locale, "settings.nav.theme")}</h1>
        </div>
      </header>
      <ThemeEditor locale={ctx.locale} initial={mergeTheme(ctx.workspace.theme) as Theme} preview={preview} saveTheme={saveTheme} uploadLogo={uploadLogo} />
    </>
  );
}
