import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, must } from "@/lib/db";
import { audit, done, settingsCtx, str } from "@/lib/settings";
import { mergeTheme } from "@/lib/theme";
import { avatarView } from "@/lib/avatar";
import { companyName, readAgentDisplay } from "@/lib/agent-display";
import { widgetSetting } from "@/lib/locale";
import { t } from "@/lib/i18n";
import LogoRow from "./LogoRow";
import ConfirmDialog from "@/components/console/ConfirmDialog";

export const dynamic = "force-dynamic";

type BH = { tz: string; days: number[]; start: string; end: string };
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const LOGO_TYPES: Record<string, string> = { "image/png": "png", "image/svg+xml": "svg", "image/jpeg": "jpg", "image/webp": "webp" };
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const TZS: [string, string][] = [
  ["Asia/Seoul", "seoul"], ["Asia/Tokyo", "tokyo"], ["Asia/Singapore", "singapore"],
  ["Asia/Ho_Chi_Minh", "hoChiMinh"], ["Europe/London", "london"], ["America/New_York", "newYork"],
  ["America/Los_Angeles", "losAngeles"], ["UTC", "utc"],
];
function validTz(tz: string) {
  try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; }
}

export default async function General({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ ok?: string; e?: string }> }) {
  const { ws } = await params;
  const sp = await searchParams;
  const ctx = await settingsCtx(ws, "workspace.settings", "settings");
  const bh = ((ctx.workspace.settings as { businessHours?: BH }).businessHours ?? { tz: "Asia/Seoul", days: [1, 2, 3, 4, 5], start: "09:00", end: "18:00" }) as BH;

  async function save(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "workspace.settings", "settings");
    const name = str(f, "name", 80);
    const start = str(f, "start", 5), end = str(f, "end", 5), tz = str(f, "tz", 60) || "Asia/Seoul";
    const days = f.getAll("days").map(Number).filter((d) => d >= 0 && d <= 6);
    if (!name || !TIME.test(start) || !TIME.test(end) || start >= end) redirect(`/console/${ws}/settings?e=1`);
    if (!validTz(tz)) redirect(`/console/${ws}/settings?e=tz`);
    const cur = must(await db().from("workspaces").select("settings").eq("id", c.workspace.id).single()) as { settings: Record<string, unknown> };
    const an = String(f.get("agent_name")), aa = String(f.get("agent_avatar"));
    const settings = {
      ...cur.settings, businessHours: { tz, days, start, end },
      agent_display: an === "company" || an === "company_name" ? an : "name", agent_avatar: aa === "logo" ? "logo" : "member",
      widget_locale: ["ko", "en", "auto"].includes(String(f.get("widget_locale"))) ? String(f.get("widget_locale")) : "ko",
    };
    must(await db().from("workspaces").update({ name, settings }).eq("id", c.workspace.id).select("id").single());
    await audit(c, "workspace.settings_updated", "workspace", c.workspace.id, { name, businessHours: settings.businessHours, agent_display: settings.agent_display, agent_avatar: settings.agent_avatar, widget_locale: settings.widget_locale });
    done(ws, "");
    redirect(`/console/${ws}/settings?ok=1`);
  }

  // 로고는 테마의 logo.light 와 같은 값이다. 올리거나 빼면 바로 저장한다
  async function setLogo(f: FormData): Promise<{ url?: string | null; error?: string }> {
    "use server";
    const c = await settingsCtx(ws, "theme.manage", "settings");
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
    await audit(c, "workspace.delete_requested", "workspace", c.workspace.id, {});
    revalidatePath(`/console/${ws}`, "layout");
    redirect(`/console/${ws}/inbox`);
  }

  const T = (key: string, vars?: Record<string, string | number>) => t(ctx.locale, key, vars);
  const theme = mergeTheme(ctx.workspace.theme);
  const cur = readAgentDisplay(ctx.workspace.settings);
  const company = companyName(ctx.workspace, ctx.workspace.theme), me = ctx.account.name || T("common.name");
  const mine = avatarView(ctx.account), logo = theme.logo?.light ?? null;
  const NAMES: [string, string, string][] = [["company", T("settings.general.agentNameCompany"), company], ["company_name", T("settings.general.agentNameCompanyAndName"), `${company} (${me})`], ["name", T("settings.general.agentNameName"), me]];
  const Pv = ({ nm, logoAv }: { nm: string; logoAv: boolean }) => (
    <span className="q-npv" aria-hidden="true">
      {logoAv
        ? (logo ? <img className="q-wl" src={logo} alt="" /> : <span className="q-wl">{[...company][0] ?? "q"}</span>)
        : <span className="q-av-sm" style={{ background: mine.bg }}>{mine.src && <img src={mine.src} alt="" />}</span>}
      <span className="who"><span className="nm">{nm}</span><span className="bb">{T("settings.general.previewGreeting")}</span></span>
    </span>
  );

  return (
    <>
      <header className="q-head">
        <div>
          <h1>{T("settings.nav.general")}</h1>
        </div>
      </header>
      {sp.ok && <p className="q-flash" role="status">{T("common.saved")}</p>}
      {sp.e && <p className="q-flash err" role="alert">{sp.e === "tz" ? T("settings.general.errorTimezone") : T("settings.general.errorNameOrHours")}</p>}
      <form action={save}>
        <section className="q-sec">
          <h2>{T("settings.general.workspace")}</h2>
          <LogoRow initial={theme.logo?.light ?? null} letter={(theme.name ?? ctx.workspace.name ?? "q").slice(0, 1)} locale={ctx.locale} setLogo={setLogo} />
          <label className="q-frow"><span className="lbl">{T("common.name")}</span>
            <input className="q-input" name="name" defaultValue={ctx.workspace.name} required maxLength={80} style={{ maxWidth: 400 }} />
          </label>
        </section>
        <section className="q-sec">
          <h2>{T("settings.general.agentNameTitle")}</h2>
          <div className="q-nopts" role="radiogroup" aria-label={T("settings.general.agentNameTitle")}>
            {NAMES.map(([v, l, nm]) => (
              <label key={v} className="q-nopt"><span className="nt"><input type="radio" name="agent_name" value={v} defaultChecked={cur.name === v} />{l}</span><Pv nm={nm} logoAv={cur.avatar === "logo"} /></label>
            ))}
          </div>
          <span className="q-muted">{T("settings.general.agentNameHint")}</span>
        </section>
        <section className="q-sec">
          <h2>{T("settings.general.agentAvatarTitle")}</h2>
          <div className="q-nopts" role="radiogroup" aria-label={T("settings.general.agentAvatarTitle")}>
            {([["logo", T("settings.general.agentAvatarLogo")], ["member", T("settings.general.agentAvatarMember")]] as const).map(([v, l]) => (
              <label key={v} className="q-nopt"><span className="nt"><input type="radio" name="agent_avatar" value={v} defaultChecked={cur.avatar === v} />{l}</span><Pv nm={me} logoAv={v === "logo"} /></label>
            ))}
          </div>
          <span className="q-muted">{T("settings.general.agentAvatarHint")}</span>
        </section>
        <section className="q-sec">
          <h2>{T("settings.general.widgetLanguage")}</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <label className="sr-only" htmlFor="wlang">{T("settings.general.widgetLanguage")}</label>
            <select id="wlang" className="q-input" name="widget_locale" defaultValue={widgetSetting(ctx.workspace.settings)} style={{ width: 280 }}>
              <option value="ko">{T("settings.language.ko")}</option><option value="en">{T("settings.language.en")}</option><option value="auto">{T("settings.general.widgetLanguageAuto")}</option>
            </select>
            <span className="q-muted">{T("settings.general.widgetLanguageHint")}</span>
          </div>
        </section>
        <section className="q-sec">
          <h2>{T("settings.general.businessHours")}</h2>
          <div className="q-frow"><span className="lbl">{T("settings.general.businessDays")}</span>
            <div className="q-frow-ctl" role="group" aria-label={T("settings.general.businessDays")} style={{ gap: 6 }}>
              {DAYS.map((d, i) => (
                <label key={i} className="q-day"><input className="sr-only" type="checkbox" name="days" value={i} defaultChecked={bh.days.includes(i)} />{T(`settings.general.day.${d}`)}</label>
              ))}
            </div>
          </div>
          <div className="q-frow"><span className="lbl">{T("settings.general.hours")}</span>
            <div className="q-frow-ctl">
              <label className="sr-only" htmlFor="start">{T("settings.general.start")}</label>
              <input className="q-input q-num" id="start" name="start" type="text" inputMode="numeric" pattern="([01][0-9]|2[0-3]):[0-5][0-9]" placeholder="09:00" maxLength={5} defaultValue={bh.start} style={{ width: 140 }} />
              <span className="q-muted">{T("settings.general.from")}</span>
              <label className="sr-only" htmlFor="end">{T("settings.general.end")}</label>
              <input className="q-input q-num" id="end" name="end" type="text" inputMode="numeric" pattern="([01][0-9]|2[0-3]):[0-5][0-9]" placeholder="09:00" maxLength={5} defaultValue={bh.end} style={{ width: 140 }} />
              {T("settings.general.until") && <span className="q-muted">{T("settings.general.until")}</span>}
            </div>
          </div>
          <label className="q-frow"><span className="lbl">{T("settings.general.timezone")}</span>
            <select className="q-input" name="tz" defaultValue={bh.tz} style={{ width: 240 }}>
              {!TZS.some(([v]) => v === bh.tz) && <option value={bh.tz}>{bh.tz}</option>}
              {TZS.map(([v, l]) => <option key={v} value={v}>{T(`settings.general.tz.${l}`)}</option>)}
            </select>
          </label>
        </section>
        <div className="q-actions" style={{ paddingTop: 24, borderTop: "var(--q-hair) solid var(--q-line)" }}><button className="q-btn">{T("common.save")}</button></div>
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
