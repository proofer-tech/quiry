import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, must } from "@/lib/db";
import { audit, done, settingsCtx, str } from "@/lib/settings";
import { mergeTheme } from "@/lib/theme";
import { avatarView } from "@/lib/avatar";
import { companyName, readAgentDisplay } from "@/lib/agent-display";
import { widgetSetting } from "@/lib/locale";
import LogoRow from "./LogoRow";

export const dynamic = "force-dynamic";

type BH = { tz: string; days: number[]; start: string; end: string };
const DAYS = ["일", "월", "화", "수", "목", "금", "토"];
const LOGO_TYPES: Record<string, string> = { "image/png": "png", "image/svg+xml": "svg", "image/jpeg": "jpg", "image/webp": "webp" };
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const TZS: [string, string][] = [
  ["Asia/Seoul", "(GMT+09:00) 서울"], ["Asia/Tokyo", "(GMT+09:00) 도쿄"], ["Asia/Singapore", "(GMT+08:00) 싱가포르"],
  ["Asia/Ho_Chi_Minh", "(GMT+07:00) 호찌민"], ["Europe/London", "(GMT+00:00) 런던"], ["America/New_York", "(GMT-05:00) 뉴욕"],
  ["America/Los_Angeles", "(GMT-08:00) 로스앤젤레스"], ["UTC", "(GMT+00:00) UTC"],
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
      if (!(file instanceof File)) return { error: "파일을 골라 주세요." };
      const ext = LOGO_TYPES[file.type];
      if (!ext) return { error: "png, svg, jpg, webp 파일만 올릴 수 있어요." };
      if (file.size > 800 * 1024) return { error: "800KB 이하 파일만 올릴 수 있어요." };
      const path = `${c.workspace.id}/logo-light-${Date.now()}.${ext}`;
      const up = await db().storage.from("branding").upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false });
      if (up.error) return { error: "올리지 못했어요. 다시 시도해 주세요." };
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

  const theme = mergeTheme(ctx.workspace.theme);
  const cur = readAgentDisplay(ctx.workspace.settings);
  const company = companyName(ctx.workspace, ctx.workspace.theme), me = ctx.account.name || "이름";
  const mine = avatarView(ctx.account), logo = theme.logo?.light ?? null;
  const NAMES: [string, string, string][] = [["company", "회사명만", company], ["company_name", "회사명과 이름", `${company} (${me})`], ["name", "이름만", me]];
  const Pv = ({ nm, logoAv }: { nm: string; logoAv: boolean }) => (
    <span className="q-npv" aria-hidden="true">
      {logoAv
        ? (logo ? <img className="q-wl" src={logo} alt="" /> : <span className="q-wl">{[...company][0] ?? "q"}</span>)
        : <span className="q-av-sm" style={{ background: mine.bg }}>{mine.src && <img src={mine.src} alt="" />}</span>}
      <span className="who"><span className="nm">{nm}</span><span className="bb">안녕하세요</span></span>
    </span>
  );

  return (
    <>
      <header className="q-head">
        <div>
          <h1>일반</h1>
        </div>
      </header>
      {sp.ok && <p className="q-flash" role="status">저장했어요.</p>}
      {sp.e && <p className="q-flash err" role="alert">{sp.e === "tz" ? "시간대를 목록에서 골라 주세요." : "이름을 입력하고 시작 시간을 끝 시간보다 앞으로 맞춰 주세요."}</p>}
      <form action={save}>
        <section className="q-sec">
          <h2>워크스페이스</h2>
          <LogoRow initial={theme.logo?.light ?? null} letter={(theme.name ?? ctx.workspace.name ?? "q").slice(0, 1)} setLogo={setLogo} />
          <label className="q-frow"><span className="lbl">이름</span>
            <input className="q-input" name="name" defaultValue={ctx.workspace.name} required maxLength={80} style={{ maxWidth: 400 }} />
          </label>
        </section>
        <section className="q-sec">
          <h2>고객에게 보이는 이름</h2>
          <div className="q-nopts" role="radiogroup" aria-label="고객에게 보이는 이름">
            {NAMES.map(([v, l, nm]) => (
              <label key={v} className="q-nopt"><span className="nt"><input type="radio" name="agent_name" value={v} defaultChecked={cur.name === v} />{l}</span><Pv nm={nm} logoAv={cur.avatar === "logo"} /></label>
            ))}
          </div>
          <span className="q-muted">위젯, 알림 메일과 문자에서 답한 사람의 이름을 이렇게 보여 줘요</span>
        </section>
        <section className="q-sec">
          <h2>고객에게 보이는 사진</h2>
          <div className="q-nopts" role="radiogroup" aria-label="고객에게 보이는 사진">
            {([["logo", "워크스페이스 로고"], ["member", "멤버 사진"]] as const).map(([v, l]) => (
              <label key={v} className="q-nopt"><span className="nt"><input type="radio" name="agent_avatar" value={v} defaultChecked={cur.avatar === v} />{l}</span><Pv nm={me} logoAv={v === "logo"} /></label>
            ))}
          </div>
          <span className="q-muted">멤버 사진은 각자 내 정보에서 정한 사진이에요</span>
        </section>
        <section className="q-sec">
          <h2>위젯 언어</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <label className="sr-only" htmlFor="wlang">위젯 언어</label>
            <select id="wlang" className="q-input" name="widget_locale" defaultValue={widgetSetting(ctx.workspace.settings)} style={{ width: 280 }}>
              <option value="ko">한국어</option><option value="en">English</option><option value="auto">방문자 브라우저 언어 따르기</option>
            </select>
            <span className="q-muted">위젯과 고객에게 가는 알림 메일, 문자에 써요. 브라우저 언어를 따르면 한국어가 아닌 방문자에게는 영어로 보여요. 위젯 이름과 인사말은 입력한 그대로 보여요</span>
          </div>
        </section>
        <section className="q-sec">
          <h2>운영 시간</h2>
          <div className="q-frow"><span className="lbl">운영 요일</span>
            <div className="q-frow-ctl" role="group" aria-label="운영 요일" style={{ gap: 6 }}>
              {DAYS.map((d, i) => (
                <label key={i} className="q-day"><input className="sr-only" type="checkbox" name="days" value={i} defaultChecked={bh.days.includes(i)} />{d}</label>
              ))}
            </div>
          </div>
          <div className="q-frow"><span className="lbl">시간</span>
            <div className="q-frow-ctl">
              <label className="sr-only" htmlFor="start">시작</label>
              <input className="q-input q-num" id="start" name="start" type="text" inputMode="numeric" pattern="([01][0-9]|2[0-3]):[0-5][0-9]" placeholder="09:00" maxLength={5} defaultValue={bh.start} style={{ width: 140 }} />
              <span className="q-muted">부터</span>
              <label className="sr-only" htmlFor="end">끝</label>
              <input className="q-input q-num" id="end" name="end" type="text" inputMode="numeric" pattern="([01][0-9]|2[0-3]):[0-5][0-9]" placeholder="09:00" maxLength={5} defaultValue={bh.end} style={{ width: 140 }} />
              <span className="q-muted">까지</span>
            </div>
          </div>
          <label className="q-frow"><span className="lbl">시간대</span>
            <select className="q-input" name="tz" defaultValue={bh.tz} style={{ width: 240 }}>
              {!TZS.some(([v]) => v === bh.tz) && <option value={bh.tz}>{bh.tz}</option>}
              {TZS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        </section>
        <div className="q-actions" style={{ paddingTop: 24, borderTop: "var(--q-hair) solid var(--q-line)" }}><button className="q-btn">저장</button></div>
      </form>
    </>
  );
}
