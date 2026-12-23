import { db, must } from "@/lib/db";
import { consoleTitle } from "@/lib/console-title";
import { audit, done, settingsCtx } from "@/lib/settings";
import { visibleSites } from "@/lib/settings/sites";
import { sanitizeTheme } from "@/lib/settings/theme-validate";
import { purgeWidgetConfig } from "@/lib/widget";
import { t } from "@/lib/i18n";
import { canHideBrandAny, hideBrandDenied } from "@/lib/brand";
import { hasFeature } from "@/lib/plan-table";
import { mergeTheme } from "@/lib/theme";
import ThemeEditor from "../s/[site]/design/ThemeEditor";

export const dynamic = "force-dynamic";

export const generateMetadata = consoleTitle("settings.nav.design", true);

// 워크스페이스 > 디자인(시안 WsTheme). 색, 모서리, 서체, 런처 기본값을 workspaces.theme 에 저장한다.
// 이름과 로고는 기본 화면이 맡으므로 건드리지 않는다. 사이트가 따로 둔 색과 런처(overrides)는 그대로다
export default async function WsDesign({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await settingsCtx(ws, undefined, "settings/design");
  const canEdit = ctx.can("workspace.settings");
  const first = (await visibleSites(ctx))[0];

  async function saveTheme(raw: string): Promise<{ ok: boolean; errors?: string[] }> {
    "use server";
    const c = await settingsCtx(ws, "workspace.settings", "settings/design");
    let parsed: unknown;
    try { parsed = JSON.parse(raw); } catch { return { ok: false, errors: [t(c.locale, "settings.validation.themeFormat")] }; }
    const { theme, errors } = sanitizeTheme(parsed, c.locale);
    if (errors.length) return { ok: false, errors };
    const cur = must(await db().from("workspaces").select("theme").eq("id", c.workspace.id).single()) as { theme: Record<string, unknown> | null };
    const { name: _n, greeting: _g, logo: _l, ...design } = theme;
    // 이름, 인사말, 로고는 현재 저장값을 지키고 디자인 키만 바꾼다
    const next = { ...(cur.theme ?? {}), color: design.color ?? {}, radius: design.radius ?? {}, font: design.font ?? {}, launcher: design.launcher };
    if (next.launcher === undefined) delete next.launcher;
    must(await db().from("workspaces").update({ theme: next }).eq("id", c.workspace.id).select("id").single());
    await purgeWidgetConfig(c.workspace.slug);
    await audit(c, "workspace.theme_updated", "workspace", c.workspace.id, { keys: ["color", "radius", "font", "launcher"] });
    done(ws, "design"); done(ws, "");
    return { ok: true };
  }

  async function saveBrand(hide: boolean): Promise<boolean> {
    "use server";
    const c = await settingsCtx(ws, "workspace.settings", "settings/design");
    const cur = must(await db().from("workspaces").select("plan,plan_override,hide_brand,workspace_app_packs(pack)").eq("id", c.workspace.id).single()) as { plan: string; plan_override: unknown; workspace_app_packs: { pack: string }[]; hide_brand: boolean };
    if (hideBrandDenied(cur, hide)) return false;
    if (cur.hide_brand === hide) return true;
    must(await db().from("workspaces").update({ hide_brand: hide }).eq("id", c.workspace.id).select("id").single());
    await purgeWidgetConfig(c.workspace.slug);
    await audit(c, "workspace.theme_updated", "workspace", c.workspace.id, { keys: ["hide_brand"], hide_brand: hide });
    done(ws, "design"); done(ws, "");
    return true;
  }

  const { name: _n, greeting: _g, logo: _l, ...initial } = mergeTheme(ctx.workspace.theme);
  return <ThemeEditor locale={ctx.locale} initial={initial} preview={first ? { ws, widget: first.key } : null}
    site={{ name: first?.name ?? ctx.workspace.name, icon: first?.icon ?? null, basicHref: `/console/${ws}/settings` }} canEdit={canEdit} saveTheme={saveTheme}
    brand={{ partner: canHideBrandAny(ctx.workspace), hide: ctx.workspace.hide_brand === true, save: saveBrand }} />;
}
