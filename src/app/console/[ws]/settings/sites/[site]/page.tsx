import { notFound, redirect } from "next/navigation";
import { siteSettingsTitle } from "@/lib/console-title";
import { revalidatePath } from "next/cache";
import { db, must } from "@/lib/db";
import { requireAccount } from "@/lib/console-auth";
import { t } from "@/lib/i18n";
import { avatarView } from "@/lib/avatar";
import { mergeTheme } from "@/lib/theme";
import { canSite } from "@/lib/site-scope";
import { siteOp } from "@/lib/site-ops";
import { effectiveSite, isSection, WS_DEFAULT_COLS, type Section, type SiteRow } from "@/lib/site-view";
import { visibleSites } from "@/lib/settings/sites";
import ConfirmDialog from "@/components/console/ConfirmDialog";
import LogoRow from "../../LogoRow";
import InheritSection from "@/components/console/InheritSection";

export const dynamic = "force-dynamic";

type BH = { tz: string; days: number[]; start: string; end: string };
type W = { id: string; name: string; display_name: string | null; favicon: string | null; favicon_url: string | null; agent_source: "site" | "workspace"; agent_display: "company" | "company_name" | "name";
  agent_avatar: "logo" | "member"; widget_locale: "ko" | "en" | "auto"; business_hours: BH; privacy_url: string | null; overrides: string[] | null };
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const TZS: [string, string][] = [
  ["Asia/Seoul", "seoul"], ["Asia/Tokyo", "tokyo"], ["Asia/Singapore", "singapore"], ["Asia/Ho_Chi_Minh", "hoChiMinh"],
  ["Europe/London", "london"], ["America/New_York", "newYork"], ["America/Los_Angeles", "losAngeles"], ["UTC", "utc"],
];
const ICON_TYPES: Record<string, string> = { "image/png": "png", "image/svg+xml": "svg", "image/x-icon": "ico", "image/vnd.microsoft.icon": "ico", "image/webp": "webp" };
const validTz = (tz: string) => { try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; } };
const COLS = "id,name,display_name,favicon,favicon_url,agent_source,agent_display,agent_avatar,widget_locale,business_hours,privacy_url,overrides";

export const generateMetadata = siteSettingsTitle("settings.site.tab.basic");

// 사이트 > 기본(시안 SiteBasic). 저장은 사이트 범위 op(site-ops)를 거쳐 그 사이트 한 행에만 쓴다. 사이트 관리 권한이 없으면 읽기만 된다
export default async function SiteBasic({ params, searchParams }: { params: Promise<{ ws: string; site: string }>; searchParams: Promise<{ ok?: string; e?: string }> }) {
  const { ws, site } = await params;
  const sp = await searchParams;
  const here = `/console/${ws}/settings/sites/${site}`;
  const ctx = await requireAccount(ws, here);
  const s = (await visibleSites(ctx)).find((x) => x.key === site);
  if (!s) notFound();
  const raw = must(await db().from("widgets").select(COLS).eq("id", s.id).eq("workspace_id", ctx.workspace.id).single()) as W;
  // 같게인 섹션은 워크스페이스 값을 보여 준다(잠긴 채로)
  const wsRow = must(await db().from("workspaces").select(WS_DEFAULT_COLS).eq("id", ctx.workspace.id).single());
  const w = effectiveSite(wsRow as never, raw as unknown as SiteRow) as unknown as W;
  const own = new Set(raw.overrides ?? []);
  const manage = await canSite(ctx, "site.manage", s.id);
  const T = (k: string, v?: Record<string, string | number>) => t(ctx.locale, k, v);
  const siteName = w.display_name || w.name;
  const auto = w.favicon_url ?? w.favicon ?? null;

  // 서버 액션이 클로저로 잡는 값은 직렬화되어 클라이언트 컴포넌트로 넘어간다. 일반 함수(예: refresh 헬퍼)를 잡으면 렌더가 실패하므로 액션 안에서 직접 부른다
  // 서버 액션마다 로그인과 사이트 범위 권한을 다시 확인한다(site-ops 의 assertCanSite)
  async function run(op: string, body: Record<string, unknown>) {
    "use server";
    const c = await requireAccount(ws, here);
    return siteOp(c, op, { site_id: s!.id, ...body });
  }

  async function save(f: FormData) {
    "use server";
    // 같게인 섹션은 폼에 값이 없다. 저장하는 순간의 overrides 를 다시 읽어 따로인 섹션만 저장한다
    const cur = must(await db().from("widgets").select("overrides").eq("id", s!.id).eq("workspace_id", ctx.workspace.id).single()) as { overrides: string[] | null };
    const has = (k: string) => (cur.overrides ?? []).includes(k);
    const name = String(f.get("name") ?? "").trim(), tz = String(f.get("tz") ?? ""), start = String(f.get("start") ?? ""), end = String(f.get("end") ?? "");
    const days = f.getAll("days").map(Number);
    if (!name) redirect(`${here}?e=name`);
    if (has("hours") && !validTz(tz)) redirect(`${here}?e=hours`);
    const body: Record<string, unknown> = { name };
    if (has("locale")) body.widget_locale = f.get("widget_locale");
    if (has("hours")) body.business_hours = { tz, days, start, end };
    if (has("privacy")) body.privacy_url = String(f.get("privacy_url") ?? "");
    const a = await run("site-basic", body);
    if (!a || a.status !== 200) redirect(`${here}?e=${(a?.body as { field?: string })?.field === "privacy_url" ? "url" : "hours"}`);
    if (has("responder")) {
      const b = await run("site-agent", { agent_source: f.get("responder"), agent_display: f.get("agent_name"), agent_avatar: f.get("agent_avatar") });
      if (!b || b.status !== 200) redirect(`${here}?e=1`);
    }
    revalidatePath(`/console/${ws}`, "layout");
    redirect(`${here}?ok=1`);
  }

  // 같게/따로 전환. 저장 버튼과 별개로 바로 반영한다(권한은 siteOp 가 다시 확인한다)
  async function setOwn(section: string, on: boolean) {
    "use server";
    if (!isSection(section)) return false;
    const r = await run("site-override", { section, own: on });
    revalidatePath(`/console/${ws}`, "layout");
    return r?.status === 200;
  }

  // 파비콘은 올리거나 빼면 바로 저장한다. 빼면 사이트에서 읽은 파비콘(favicon)으로 돌아간다
  async function setFavicon(f: FormData): Promise<{ url?: string | null; error?: string }> {
    "use server";
    const c = await requireAccount(ws, here);
    let url: string | null = null;
    if (!f.get("remove")) {
      const file = f.get("file");
      if (!(file instanceof File)) return { error: t(c.locale, "settings.validation.chooseFile") };
      const ext = ICON_TYPES[file.type];
      if (!ext) return { error: t(c.locale, "settings.site.basic.faviconTypes") };
      if (file.size > 200 * 1024) return { error: t(c.locale, "settings.site.basic.faviconSize") };
      const path = `${c.workspace.id}/site-${s!.id}-favicon-${Date.now()}.${ext}`;
      const up = await db().storage.from("branding").upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false });
      if (up.error) return { error: t(c.locale, "settings.validation.uploadFailed") };
      url = db().storage.from("branding").getPublicUrl(path).data.publicUrl;
    }
    const r = await siteOp(c, "site-basic", { site_id: s!.id, favicon_url: url });
    if (!r || r.status !== 200) return { error: t(c.locale, "common.retryFailed") };
    revalidatePath(`/console/${ws}`, "layout");
    return { url: url ?? w.favicon };
  }

  async function remove() {
    "use server";
    const r = await run("site-delete", {});
    const st = r?.status;
    if (st === 409) redirect(`${here}?e=${(r!.body as { error?: string }).error === "last_site" ? "last" : "convs"}`);
    if (st !== 200) redirect(`${here}?e=1`);
    revalidatePath(`/console/${ws}`, "layout");
    redirect(`/console/${ws}/settings`);
  }

  const theme = mergeTheme(ctx.workspace.theme);
  const wsLogo = theme.logo?.light ?? null, wsName = ctx.workspace.name, wsLetter = [...wsName][0] ?? "q";
  const me = ctx.account.name || T("common.name"), mine = avatarView(ctx.account);
  const bh = w.business_hours;
  const dis = !manage;
  // 응대 표시 미리보기: 사이트면 사이트 이름과 파비콘, 워크스페이스면 이름과 로고. 둘 다 그리고 고른 라디오에 맞는 쪽만 CSS(:has)로 보인다
  const bySite = { name: siteName, icon: auto, letter: [...siteName][0]?.toUpperCase() ?? "?", site: true };
  const byWs = { name: wsName, icon: wsLogo, letter: wsLetter, site: false };
  const BOTH = [["q-by-site", bySite], ["q-by-ws", byWs]] as const;
  const Mark = ({ icon, letter, site }: { icon: string | null; letter: string; site: boolean }) =>
    site ? <span className="q-wl" style={{ background: "var(--q-surface)", boxShadow: "inset 0 0 0 var(--q-line-w) var(--q-line)", color: "var(--q-ink-sub)" }}>{icon ? <img src={icon} alt="" style={{ width: 20, height: 20, objectFit: "contain", boxShadow: "none" }} /> : letter}</span>
      : icon ? <img className="q-wl" src={icon} alt="" /> : <span className="q-wl">{letter}</span>;
  const Pv = ({ nm, logoAv, src, cls }: { nm: string; logoAv: boolean; src: typeof bySite; cls: string }) => (
    <span className={`q-npv ${cls}`} aria-hidden="true">
      {logoAv ? <Mark icon={src.icon} letter={src.letter} site={src.site} /> : <span className="q-av-sm" style={{ background: mine.bg }}>{mine.src && <img src={mine.src} alt="" />}</span>}
      <span className="who"><span className="nm">{nm}</span><span className="bb">{T("settings.general.previewGreeting")}</span></span>
    </span>
  );
  const err = ({ "1": "common.retryFailed", name: "settings.site.errorName", hours: "settings.site.basic.errorHours", url: "settings.site.basic.errorUrl", last: "settings.site.basic.errorLastSite", convs: "settings.site.basic.errorHasConversations" } as Record<string, string>)[sp.e ?? ""];
  const NAMES: [string, string, (n: string) => string][] = [["company", T("settings.site.basic.nameSite"), (n) => n], ["company_name", T("settings.site.basic.nameSiteAndMember"), (n) => `${n} (${me})`], ["name", T("settings.site.basic.nameMember"), () => me]];

  return (
    <>
      {sp.ok && <p className="q-flash" role="status">{T("common.saved")}</p>}
      {err && <p className="q-flash err" role="alert">{T(err)}</p>}
      {dis && <p className="q-muted" style={{ marginBottom: 16 }}>{T("settings.site.basic.readOnly")}</p>}
      <form action={save}>
        <fieldset disabled={dis} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <section className="q-sec first">
            <h2>{T("settings.site.basic.title")}</h2>
            <LogoRow initial={auto} letter={[...siteName][0]?.toUpperCase() ?? "?"} locale={ctx.locale} setLogo={setFavicon} label={T("settings.site.basic.favicon")} alt={T("settings.site.basic.currentFavicon")}
              hint={T("settings.site.basic.faviconHint")} accept="image/png,image/svg+xml,image/x-icon,image/webp" favicon readOnly={dis} />
            <label className="q-frow"><span className="lbl">{T("common.name")}</span>
              <input className="q-input" name="name" defaultValue={siteName} required maxLength={40} style={{ maxWidth: 400 }} />
            </label>
          </section>
          <InheritSection title={T("settings.site.basic.responderTitle")} own={own.has("responder")} locked={dis} setOwn={setOwn.bind(null, "responder")} wsHref={`/console/${ws}/settings`}
            wsLabel={T("settings.site.inherit.from", { where: T("settings.site.inherit.whereGeneral") })} same={T("settings.site.inherit.same")} ownLabel={T("settings.site.inherit.own")}
            ariaLabel={T("settings.site.inherit.aria", { name: T("settings.site.basic.responderTitle") })}>
              <div className="q-field" style={{ gap: 12 }}>
                <span>{T("settings.site.basic.responder")}</span>
                <div className="q-nopts" role="radiogroup" aria-label={T("settings.site.basic.responder")} style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))", maxWidth: 480 }}>
                  {([["site", T("settings.site.basic.responderSite"), { name: siteName, icon: auto, letter: [...siteName][0]?.toUpperCase() ?? "?", site: true }],
                    ["workspace", T("settings.site.basic.responderWorkspace"), { name: wsName, icon: wsLogo, letter: wsLetter, site: false }]] as const).map(([v, l, src]) => (
                    <label key={v} className="q-nopt"><span className="nt"><input type="radio" name="responder" value={v} defaultChecked={w.agent_source === v} />{l}</span>
                      <span className="q-npv" aria-hidden="true"><Mark icon={src.icon} letter={src.letter} site={src.site} /><span className="who"><span className="nm">{src.name}</span><span className="bb">{T("settings.general.previewGreeting")}</span></span></span></label>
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
          </InheritSection>
          <InheritSection title={T("settings.general.widgetLanguage")} own={own.has("locale")} locked={dis} setOwn={setOwn.bind(null, "locale")} wsHref={`/console/${ws}/settings`}
            wsLabel={T("settings.site.inherit.from", { where: T("settings.site.inherit.whereGeneral") })} same={T("settings.site.inherit.same")} ownLabel={T("settings.site.inherit.own")}
            ariaLabel={T("settings.site.inherit.aria", { name: T("settings.general.widgetLanguage") })}>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <label className="sr-only" htmlFor="wlang">{T("settings.general.widgetLanguage")}</label>
                <select id="wlang" className="q-input" name="widget_locale" defaultValue={w.widget_locale} style={{ width: 280 }}>
                  <option value="ko">{T("settings.language.ko")}</option><option value="en">{T("settings.language.en")}</option><option value="auto">{T("settings.general.widgetLanguageAuto")}</option>
                </select>
                <span className="q-muted">{T("settings.general.widgetLanguageHint")}</span>
              </div>
          </InheritSection>
          <InheritSection title={T("settings.general.businessHours")} own={own.has("hours")} locked={dis} setOwn={setOwn.bind(null, "hours")} wsHref={`/console/${ws}/settings`}
            wsLabel={T("settings.site.inherit.from", { where: T("settings.site.inherit.whereGeneral") })} same={T("settings.site.inherit.same")} ownLabel={T("settings.site.inherit.own")}
            ariaLabel={T("settings.site.inherit.aria", { name: T("settings.general.businessHours") })}>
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
          </InheritSection>
          <InheritSection title={T("settings.site.basic.privacyTitle")} own={own.has("privacy")} locked={dis} setOwn={setOwn.bind(null, "privacy")} wsHref={`/console/${ws}/settings`}
            wsLabel={T("settings.site.inherit.from", { where: T("settings.site.inherit.whereGeneral") })} same={T("settings.site.inherit.same")} ownLabel={T("settings.site.inherit.own")}
            ariaLabel={T("settings.site.inherit.aria", { name: T("settings.site.basic.privacyTitle") })}>
              <label className="q-frow top"><span className="lbl">{T("settings.site.basic.privacyUrl")}</span>
                <span className="q-field">
                  <input className="q-input" type="url" name="privacy_url" defaultValue={w.privacy_url ?? ""} placeholder="https://" maxLength={2048} style={{ maxWidth: 480 }} />
                  <span className="q-muted">{T("settings.site.basic.privacyHint")}</span>
                </span>
              </label>
          </InheritSection>
          {manage && <div className="q-actions q-foot"><button className="q-btn">{T("common.save")}</button></div>}
        </fieldset>
      </form>
      {manage && (
        <section className="q-sec" style={{ marginTop: 40 }}>
          <h2>{T("settings.site.basic.deleteTitle")}</h2>
          <div className="q-actions">
            <ConfirmDialog locale={ctx.locale} trigger={T("settings.site.basic.deleteButton", { name: siteName })} title={T("settings.site.basic.deleteDialogTitle")} body={T("settings.site.basic.deleteDialogBody")}
              confirm={T("settings.site.basic.deleteConfirm")} action={remove} />
          </div>
        </section>
      )}
    </>
  );
}
