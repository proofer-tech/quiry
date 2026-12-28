import { redirect } from "next/navigation";
import { consoleTitle } from "@/lib/console-title";
import { hasFeature } from "@/lib/plan-table";
import { ExportButton } from "@/components/console/ExportButton";
import { revalidatePath } from "next/cache";
import { db, must } from "@/lib/db";
import { audit, done, settingsCtx, str } from "@/lib/settings";
import { purgeWidgetConfig } from "@/lib/widget";
import { storeLogo } from "@/lib/workspace-logo";
import { mergeTheme } from "@/lib/theme";
import { avatarView } from "@/lib/avatar";
import { buildPatch, oneOf, httpUrl, parseHours } from "@/lib/site-settings";
import { t } from "@/lib/i18n";
import { planPath, profileUrl } from "@/lib/base-url";
import LogoRow from "./LogoRow";
import ConversationImportSection from "./ConversationImportSection";
import { importConversationText, importRecentText } from "@/lib/import-props";
import { recentConversationImports, workspaceTz } from "@/lib/import";
import { t as tr, tn } from "@/lib/i18n";
import ConfirmDialog from "@/components/console/ConfirmDialog";
import { deleteCardsOf } from "@/lib/payapp-card";

export const dynamic = "force-dynamic";

type BH = { tz: string; days: number[]; start: string; end: string };
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const TZS: [string, string][] = [
  ["Asia/Seoul", "seoul"], ["Asia/Tokyo", "tokyo"], ["Asia/Singapore", "singapore"], ["Asia/Ho_Chi_Minh", "hoChiMinh"],
  ["Europe/London", "london"], ["America/New_York", "newYork"], ["America/Los_Angeles", "losAngeles"], ["UTC", "utc"],
];

export const generateMetadata = consoleTitle("settings.nav.general", true);

export default async function General({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ ok?: string; e?: string }> }) {
  const { ws } = await params;
  const sp = await searchParams;
  const ctx = await settingsCtx(ws, "workspace.settings", "settings");

  async function save(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "workspace.settings", "settings");
    const name = str(f, "name", 80);
    if (!name) redirect(`/console/${ws}/settings?e=1`);
    // 응대 표시, 위젯 언어, 운영 시간, 개인정보 처리방침 기본값. 사이트 저장과 같은 검증을 쓴다
    const tz = str(f, "tz", 64);
    try { new Intl.DateTimeFormat("en", { timeZone: tz }); } catch { redirect(`/console/${ws}/settings?e=hours`); }
    const built = buildPatch({
      agent_source: f.get("responder"), agent_display: f.get("agent_name"), agent_avatar: f.get("agent_avatar"), widget_locale: f.get("widget_locale"),
      business_hours: { tz, days: f.getAll("days").map(Number), start: str(f, "start", 5), end: str(f, "end", 5) }, privacy_url: str(f, "privacy_url", 2048),
    }, { agent_source: oneOf("site", "workspace"), agent_display: oneOf("company", "company_name", "name"), agent_avatar: oneOf("logo", "member"), widget_locale: oneOf("ko", "en", "auto"), business_hours: parseHours, privacy_url: httpUrl });
    if ("bad" in built) redirect(`/console/${ws}/settings?e=${built.bad === "privacy_url" ? "url" : "hours"}`);
    must(await db().from("workspaces").update({ name, ...built.patch }).eq("id", c.workspace.id).select("id").single());
    await purgeWidgetConfig(c.workspace.slug);
    await audit(c, "workspace.settings_updated", "workspace", c.workspace.id, { name, keys: Object.keys(built.patch) });
    done(ws, "");
    redirect(`/console/${ws}/settings?ok=1`);
  }

  // 로고는 테마의 logo.light 와 같은 값이다. 올리거나 빼면 바로 저장한다
  async function setLogo(f: FormData): Promise<{ url?: string | null; error?: string }> {
    "use server";
    const c = await settingsCtx(ws, "workspace.settings", "settings");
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
    const c = await settingsCtx(ws, "workspace.delete", "settings");
    if (str(f, "typed", 200) !== c.workspace.name) redirect(`/console/${ws}/settings?e=name`);
    must(await db().from("workspaces").update({ deleted_at: new Date().toISOString() }).eq("id", c.workspace.id).select("id").single());
    await purgeWidgetConfig(c.workspace.slug);
    await deleteCardsOf(c.workspace.id);
    await audit(c, "workspace.delete_requested", "workspace", c.workspace.id, {});
    revalidatePath(`/console/${ws}`, "layout");
    redirect(`/console/${ws}/inbox`);
  }

  const T = (key: string, vars?: Record<string, string | number>) => t(ctx.locale, key, vars);

  // 지난 대화 가져오기: 이 화면은 workspace.settings 가 있어야 열리고, 잠긴 워크스페이스는 requireAccount 가 돌려보낸다
  const canImport = !ctx.workspace.locked_at && !ctx.workspace.deleted_at;
  const [recent, tz] = canImport ? await Promise.all([recentConversationImports(ctx.workspace.id), workspaceTz(ctx.workspace.id)]) : [[], ""];
  const theme = mergeTheme(ctx.workspace.theme);
  const w = must(await db().from("workspaces").select("agent_source,agent_display,agent_avatar,widget_locale,business_hours,privacy_url").eq("id", ctx.workspace.id).single()) as unknown as { agent_source: string; agent_display: string; agent_avatar: string; widget_locale: string; business_hours: BH; privacy_url: string | null };
  const bh = w.business_hours;
  const wsLogo = theme.logo?.light ?? null, wsName = ctx.workspace.name, wsLetter = [...wsName][0] ?? "q";
  const me = ctx.account.name || T("common.name"), mine = avatarView(ctx.account);
  // 응대 표시 미리보기: 사이트면 사이트 이름과 파비콘, 워크스페이스면 이름과 로고. 둘 다 그리고 고른 라디오에 맞는 쪽만 CSS(:has)로 보인다
  const bySite = { name: wsName, icon: null as string | null, letter: wsLetter.toUpperCase(), site: true };
  const byWs = { name: wsName, icon: wsLogo, letter: wsLetter, site: false };
  const BOTH = [["q-by-site", bySite], ["q-by-ws", byWs]] as const;
  const Mark = ({ icon, letter, site }: { icon: string | null; letter: string; site: boolean }) =>
    site ? <span className="q-wl" style={{ background: "var(--q-surface)", boxShadow: "inset 0 0 0 var(--q-line-w) var(--q-line)", color: "var(--q-ink-sub)" }}>{letter}</span>
      : icon ? <img className="q-wl" src={icon} alt="" /> : <span className="q-wl">{letter}</span>;
  const Pv = ({ nm, logoAv, src, cls }: { nm: string; logoAv: boolean; src: typeof bySite; cls: string }) => (
    <span className={`q-npv ${cls}`} aria-hidden="true">
      {logoAv ? <Mark icon={src.icon} letter={src.letter} site={src.site} /> : <span className="q-av-sm" style={{ background: mine.bg }}>{mine.src && <img src={mine.src} alt="" />}</span>}
      <span className="who"><span className="nm">{nm}</span><span className="bb">{T("settings.general.previewGreeting")}</span></span>
    </span>
  );
  const NAMES: [string, string, (n: string) => string][] = [["company", T("settings.site.basic.nameSite"), (n) => n], ["company_name", T("settings.site.basic.nameSiteAndMember"), (n) => `${n} (${me})`], ["name", T("settings.site.basic.nameMember"), () => me]];

  return (
    <>
      <header className="q-head">
        <div>
          <h1>{T("settings.nav.general")}</h1>
        </div>
      </header>
      {sp.ok && <p className="q-flash" role="status">{T("common.saved")}</p>}
      {sp.e && <p className="q-flash err" role="alert">{sp.e === "1" ? T("settings.general.errorName") : T(sp.e === "url" ? "settings.site.basic.errorUrl" : "settings.site.basic.errorHours")}</p>}
      <form action={save}>
        <section className="q-sec">
          <h2>{T("settings.general.workspace")}</h2>
          <LogoRow initial={theme.logo?.light ?? null} letter={(theme.name ?? ctx.workspace.name ?? "q").slice(0, 1)} locale={ctx.locale} setLogo={setLogo} />
          <label className="q-frow"><span className="lbl">{T("common.name")}</span>
            <input className="q-input" name="name" defaultValue={ctx.workspace.name} required maxLength={80} style={{ maxWidth: 400 }} />
          </label>
        </section>
          <section className="q-sec">
            <h2>{T("settings.site.basic.responderTitle")}</h2>
            <div className="q-field" style={{ gap: 12 }}>
              <span>{T("settings.site.basic.responder")}</span>
              <div className="q-nopts" role="radiogroup" aria-label={T("settings.site.basic.responder")} style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))", maxWidth: 480 }}>
                {([["site", T("settings.site.basic.responderSite"), bySite], ["workspace", T("settings.site.basic.responderWorkspace"), byWs]] as const).map(([v, l, src]) => (
                  <label key={v} className="q-nopt"><span className="nt"><input type="radio" name="responder" value={v} defaultChecked={w.agent_source === v} />{l}</span>
                    <Pv nm={src.name} logoAv src={src} cls="" /></label>
                ))}
              </div>
            </div>
            <div className="q-field" style={{ gap: 12 }}>
              <span>{T("settings.site.basic.agentName")}</span>
              <div className="q-nopts" role="radiogroup" aria-label={T("settings.site.basic.agentNameAria")}>
                {NAMES.map(([v, l, nm]) => (
                  <label key={v} className="q-nopt"><span className="nt"><input type="radio" name="agent_name" value={v} defaultChecked={w.agent_display === v} />{l}</span>{BOTH.flatMap(([c, src]) => (["logo", "member"] as const).map((av) => <Pv key={c + av} cls={`${c} q-pav-${av}`} nm={nm(src.name)} logoAv={av === "logo"} src={src} />))}</label>
                ))}
              </div>
            </div>
            <div className="q-field" style={{ gap: 12 }}>
              <span>{T("settings.site.basic.agentAvatar")}</span>
              <div className="q-nopts" role="radiogroup" aria-label={T("settings.site.basic.agentAvatarAria")}>
                {([["logo", <><span className="q-by-site">{T("settings.site.basic.avatarSite")}</span><span className="q-by-ws">{T("settings.site.basic.avatarWorkspace")}</span></>], ["member", T("settings.site.basic.avatarMember")]] as const).map(([v, l]) => (
                  <label key={v} className="q-nopt"><span className="nt"><input type="radio" name="agent_avatar" value={v} defaultChecked={w.agent_avatar === v} />{l}</span>{BOTH.flatMap(([c, src]) => NAMES.map(([n, , nm]) => <Pv key={c + n} cls={`${c} q-pnm-${n}`} nm={nm(src.name)} logoAv={v === "logo"} src={src} />))}</label>
                ))}
              </div>
            </div>
            {/* 내가 고객에게 보이는 모습: 응답 주체, 보이는 이름, 보이는 사진 조합을 모두 그리고 고른 라디오에 맞는 하나만 CSS(:has)로 보인다 */}
            <div className="q-field" style={{ gap: 12 }}>
              <span style={{ fontWeight: 400 }}>{T("settings.general.mePreview")}</span>
              <div className="q-pv" aria-label={T("settings.profile.previewAria")}>
                {BOTH.flatMap(([c, src]) => NAMES.flatMap(([n, , nm]) => (["logo", "member"] as const).map((av) => (
                  <span key={c + n + av} className={`q-pvv ${c} q-pnm-${n} q-pav-${av}`}>
                    {av === "logo" ? <Mark icon={src.icon} letter={src.letter} site={src.site} /> : <span className="q-av-sm" style={{ background: mine.bg }}>{mine.src && <img src={mine.src} alt="" />}</span>}
                    <span className="who"><span className="nm">{nm(src.name)}</span><span className="bb">{T("settings.profile.previewGreeting")}</span></span>
                  </span>
                ))))}
              </div>
              <span className="q-muted">{(([x, y]) => <>{x}<a className="q-link" href={profileUrl(ws)}>{T("settings.nav.profile")}</a>{y}</>)(T("settings.general.mePreviewHint").split("{link}"))}</span>
            </div>
          </section>
          <section className="q-sec">
            <h2>{T("settings.general.widgetLanguage")}</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <label className="sr-only" htmlFor="wlang">{T("settings.general.widgetLanguage")}</label>
              <select id="wlang" className="q-input" name="widget_locale" defaultValue={w.widget_locale} style={{ width: 280 }}>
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
                <input className="q-input q-num" id="end" name="end" type="text" inputMode="numeric" pattern="([01][0-9]|2[0-3]):[0-5][0-9]" placeholder="18:00" maxLength={5} defaultValue={bh.end} style={{ width: 140 }} />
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
          <section className="q-sec">
            <h2>{T("settings.site.basic.privacyTitle")}</h2>
            <label className="q-frow top"><span className="lbl">{T("settings.site.basic.privacyUrl")}</span>
              <span className="q-field">
                <input className="q-input" type="url" name="privacy_url" defaultValue={w.privacy_url ?? ""} placeholder="https://" maxLength={2048} style={{ maxWidth: 480 }} />
                <span className="q-muted">{T("settings.site.basic.privacyHint")}</span>
              </span>
            </label>
          </section>
        <div className="q-actions q-foot" style={{ marginBottom: 40 }}><button className="q-btn">{T("common.save")}</button></div>
      </form>
      {canImport && (
        <ConversationImportSection ws={ws} labels={importConversationText(ctx.locale)} title={T("import.conv.title")} row={T("import.set.convRow")} sub={T("import.set.convSub")} template={T("import.win.template")} upload={T("import.set.upload")}
          recent={recent.map((r) => ({ id: r.id, conversations: r.conversations, undoable: !!r.undo_until, ...importRecentText(ctx.locale, { ...r, contacts: r.conversations }, tz, new Date(), "conversations") }))} />
      )}
      {ctx.can("workspace.export") && (
        <section className="q-sec">
          <h2>{T("settings.privacy.exportTitle")}</h2>
          <span className="q-muted">{T("settings.privacy.exportHint")}</span>
          <div className="q-actions" style={{ display: "flex", gap: 8 }}>
            {hasFeature(ctx.workspace, "bulk_export")
              ? <ExportButton ws={ws} name={ctx.workspace.name} label={T("settings.privacy.exportJson")} />
              : <a className="q-btn outline" href={planPath(ws, "export")} title={T("settings.privacy.exportLocked")}>{T("settings.privacy.exportUpgrade")}</a>}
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
