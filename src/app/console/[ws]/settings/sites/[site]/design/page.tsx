import { notFound } from "next/navigation";
import { siteSettingsTitle } from "@/lib/console-title";
import { db, must } from "@/lib/db";
import { requireAccount } from "@/lib/console-auth";
import { canSite } from "@/lib/site-scope";
import { siteOp } from "@/lib/site-ops";
import { visibleSites } from "@/lib/settings/sites";
import { t } from "@/lib/i18n";
import { mergeTheme, type Theme } from "@/lib/theme";
import { effectiveSite, WS_DEFAULT_COLS, type SiteRow } from "@/lib/site-view";
import { revalidatePath } from "next/cache";
import { done } from "@/lib/settings";
import ThemeEditor from "./ThemeEditor";

export const dynamic = "force-dynamic";

export const generateMetadata = siteSettingsTitle("settings.site.tab.design");

// 사이트 > 디자인: 색, 런처, 미리보기. 값은 사이트(widgets.theme_override)에 저장하고, 디자인 수정 권한(site.design)이 없으면 읽기만 한다
export default async function DesignTab({ params }: { params: Promise<{ ws: string; site: string }> }) {
  const { ws, site } = await params;
  const base = `/console/${ws}/settings/sites/${site}`;
  const ctx = await requireAccount(ws, `${base}/design`);
  const s = (await visibleSites(ctx)).find((x) => x.key === site);
  if (!s) notFound();
  const w = must(await db().from("widgets").select("theme_override,overrides").eq("id", s.id).eq("workspace_id", ctx.workspace.id).single()) as { theme_override: Theme | null; overrides: string[] | null };
  const wsRow = must(await db().from("workspaces").select(WS_DEFAULT_COLS).eq("id", ctx.workspace.id).single());
  const eff = effectiveSite(wsRow as never, w as unknown as SiteRow); // 같게인 섹션의 사이트 값은 빠진다
  const own = { color: (w.overrides ?? []).includes("color"), launcher: (w.overrides ?? []).includes("launcher") };
  const canEdit = await canSite(ctx, "site.design", s.id);

  async function setOwn(section: "color" | "launcher", on: boolean) {
    "use server";
    if (section !== "color" && section !== "launcher") return false;
    const c = await requireAccount(ws, `${base}/design`);
    const r = await siteOp(c, "site-override", { site_id: s!.id, section, own: on });
    revalidatePath(`/console/${ws}`, "layout");
    return r?.status === 200;
  }

  async function saveTheme(raw: string): Promise<{ ok: boolean; errors?: string[] }> {
    "use server";
    const c = await requireAccount(ws, `${base}/design`);
    let parsed: unknown;
    try { parsed = JSON.parse(raw); } catch { return { ok: false, errors: [t(c.locale, "settings.validation.themeFormat")] }; }
    const r = await siteOp(c, "site-theme", { site_id: s!.id, theme: parsed }); // 권한(site.design)과 워크스페이스 범위는 op 가 확인한다
    const body = r?.body as { errors?: string[] } | undefined;
    if (r?.status !== 200) return { ok: false, errors: body?.errors ?? [t(c.locale, "settings.validation.themeFormat")] };
    done(ws, `sites/${site}/design`);
    return { ok: true };
  }

  // 이름, 인사말, 로고는 사이트 기본 값을 쓰므로 편집 값에서 뺀다
  const { name: _n, greeting: _g, logo: _l, ...initial } = mergeTheme(ctx.workspace.theme, eff.theme_override as Theme);
  return <ThemeEditor key={`${own.color}${own.launcher}`} inherit={{ own, setOwn, wsHref: `/console/${ws}/settings/design` }} locale={ctx.locale} initial={initial} preview={{ ws, widget: site }} site={{ name: s.name, icon: s.icon, basicHref: base }} canEdit={canEdit} saveTheme={saveTheme} />;
}
