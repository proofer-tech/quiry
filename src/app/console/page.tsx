import type { Metadata } from "next";
import { cache } from "react";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { isLocale, t, tn, type Locale } from "@/lib/i18n";
import { anonLocale } from "@/lib/locale";
import { currentUser, savedLocale } from "@/lib/console-auth";
import { brandedMeta } from "@/lib/host-brand";
import { avatarView } from "@/lib/avatar";
import { signAvatar } from "@/lib/avatar-sign";
import { db, rpc } from "@/lib/db";
import { keepCandidates } from "@/lib/keep-free";
import { ExportButton } from "@/components/console/ExportButton";
import { keepWorkspaceAction } from "./actions";
import KeepSubmit from "./keep-submit";

// 조사 로/으로: 받침 없음 또는 ㄹ 받침이면 로, 그 밖의 한글은 으로, 한글이 아니면 (으)로
const ro = (n: string, L: Locale) => { const c = n.trim().codePointAt(n.trim().length - 1) ?? 0; const j = (c - 0xac00) % 28; return t(L, c < 0xac00 || c > 0xd7a3 ? "console.keep.ro.any" : j === 0 || j === 8 ? "console.keep.ro.a" : "console.keep.ro.b"); };
import Inquiry from "./Inquiry";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import { baseUrl, chatBaseUrl, enterPath, CHAT_HOST, FORM_HOST, LEAD_HOST, LINK_HOST, SEND_HOST, TERM_HOST } from "@/lib/base-url";
import { installCode } from "@/lib/install-code";
import { linkPrefill } from "@/lib/link-utm";
import StartForm from "./StartForm";
import PartnerDialog from "@/components/console/PartnerDialog";
import Setup from "./Setup";
import { TrackOnMount } from "@/components/track";
import FamilyPortal from "@/app/family/Portal";
import "@/app/login/login.css";
import { plansWithLimit } from "@/lib/plan-table";

export const dynamic = "force-dynamic";

type Ws = { id: string; slug: string; name: string; theme: { logo?: { light?: string } } | null; widgets: { count: number }[]; owner_account_id: string | null; locked_at: string | null };

const PLUS = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>;
const ARROW = <svg className="chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>;

// quiry.me(패밀리 호스트): 이 주소가 로그인한 사용자의 패밀리 포털이다. chat, form, link, send, lead, term 호스트는 워크스페이스 입구 그대로다
const isFamilyHost = (h: string | null) => !!h && ![CHAT_HOST, FORM_HOST, LEAD_HOST, LINK_HOST, SEND_HOST, TERM_HOST].some((r) => r.test(h));
// 포털을 그릴지: 내 워크스페이스(삭제 제외)가 하나이고 열려 있으면 그곳, 둘 이상이면 q_last_ws 가 열린 내 워크스페이스일 때. 남길 1개 고르기(keepCandidates)가 먼저이고, 소유자가 고르기 전인 곳은 포털이 requireAccount 에서 다시 /console 로 보내 고리가 되므로 포털로 보내지 않는다.
const portalReady = cache(async (userId: string, last: string): Promise<boolean> => {
  const mem = await db().from("memberships").select("workspace_id").eq("account_id", userId).eq("status", "active");
  const ids = (mem.data ?? []).map((m) => m.workspace_id as string);
  const q = db().from("workspaces").select("slug,locked_at,keep_required_at,owner_account_id").is("deleted_at", null);
  const { data } = await (ids.length ? q.or(`owner_account_id.eq.${userId},id.in.(${ids.join(",")})`) : q.eq("owner_account_id", userId));
  const all = (data ?? []) as { slug: string; locked_at: string | null; keep_required_at: string | null; owner_account_id: string | null }[];
  const open = all.filter((w) => !w.locked_at && !(w.owner_account_id === userId && w.keep_required_at));
  const target = all.length === 1 ? open[0] : open.find((w) => w.slug === last);
  return !!target && (await keepCandidates(userId)).length === 0;
});
type Sp = { pick?: string; denied?: string; new?: string; setup?: string; limit?: string; keeperr?: string };
const plain = (sp: Sp) => !sp.pick && !sp.denied && !sp.new && !sp.setup && !sp.limit && !sp.keeperr;

export async function generateMetadata({ searchParams }: { searchParams: Promise<Sp> }): Promise<Metadata> {
  const store = await cookies(), h = await headers();
  const c = store.get("q_locale")?.value;
  const L = isLocale(c) ? c : anonLocale(h.get("accept-language"));
  // 본문이 포털을 그리는 조건(portalReady)과 같으므로 탭 제목도 패밀리. cache 라 같은 요청에서 한 번만 조회한다
  const user = isFamilyHost(h.get("host")) && plain(await searchParams) ? await currentUser() : null;
  if (user && (await portalReady(user.id, store.get("q_last_ws")?.value ?? ""))) {
    const P = (await savedLocale()) ?? L; // 포털 본문은 계정 언어(ctx.locale)로 그린다
    return brandedMeta(t(P, "family.tabTitle"), h.get("host"), P);
  }
  return brandedMeta(t(L, "console.workspaces.list"), h.get("host"), L);
}

// 콘솔 입구: 들어갈 곳이 하나면 바로, 둘 이상이면 선택 카드(시안 WorkspacePick), 없으면 안내 카드(WorkspaceNone)
export default async function ConsoleHome({ searchParams }: { searchParams: Promise<{ pick?: string; link_url?: string; denied?: string; new?: string; setup?: string; limit?: string; keeperr?: string }> }) {
  const sp = await searchParams;
  const store = await cookies();
  const c = store.get("q_locale")?.value;
  const locale = isLocale(c) ? c : anonLocale((await headers()).get("accept-language"));
  const user = await currentUser();
  // link 랜딩에서 줄일 주소를 넣고 온 경우(link_url): 로그인 왕복 동안 이 주소를 next 에 실어 보내고, 로그인 뒤 링크 목록의 새 링크 창으로 채운다
  const host = (await headers()).get("host");
  const lu = LINK_HOST.test(host ?? "") ? linkPrefill(sp.link_url) : null;
  if (!user) redirect(`/login?next=${encodeURIComponent(lu ? `/console?link_url=${encodeURIComponent(lu)}` : "/console")}`);
  // form., link. 에서 로그인하면 next 기본값 /console 로 여기 온다. 그 호스트에서는 설문 목록(/:ws), 링크 목록(/:ws/links)으로 들어간다
  // 패밀리 호스트의 첫 화면은 포털이다(/auth/enter 도 여기로 돌아오므로 이 판정이 앞서야 이동 고리가 생기지 않는다)
  const family = isFamilyHost(host);
  if (user && family && plain(sp) && (await portalReady(user.id, store.get("q_last_ws")?.value ?? ""))) return <FamilyPortal home="/console" />;
  const enter = (slug: string, keep = false) => enterPath(host, slug, keep) + (lu ? `?new=1&url=${encodeURIComponent(lu)}` : "");
  const email = (user.email ?? "").toLowerCase();

  // 소유 + 멤버십을 한 번에 가져오므로 같은 워크스페이스가 두 번 세어지지 않는다
  const mem = await db().from("memberships").select("workspace_id").eq("account_id", user.id).eq("status", "active");
  const ids = (mem.data ?? []).map((m) => m.workspace_id as string);
  const q = db().from("workspaces").select("id,slug,name,theme,locked_at,owner_account_id,widgets(count)").order("name");
  const { data } = await (ids.length ? q.or(`owner_account_id.eq.${user.id},id.in.(${ids.join(",")})`) : q.eq("owner_account_id", user.id));
  const list = (data ?? []) as unknown as Ws[];

  if (!family && list.length === 1 && !list[0].locked_at && !sp.denied && !sp.new && !sp.setup) redirect(enter(list[0].slug));
  if (!list.length && !sp.denied) {
    // 초대는 워크스페이스에 들어갈 때 수락되므로 받은 초대가 있으면 그 곳으로 보낸다
    if (email) {
      const inv = await db().from("invitations").select("workspaces(slug)").eq("email", email).is("accepted_at", null).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(1).maybeSingle();
      const slug = (inv.data as unknown as { workspaces: { slug: string } | null } | null)?.workspaces?.slug;
      if (slug) redirect(enter(slug, true));
    }
    // 소유자 지정 전 첫 로그인: OWNER_EMAIL 만 proofer 로 가서 console-auth 가 소유자로 지정한다
    if (email && email === (process.env.OWNER_EMAIL ?? "").toLowerCase()) redirect(enter("proofer", true));
  }

  // Free 는 소유한 워크스페이스 1개까지(초대받은 것은 세지 않는다). 막는 것은 서버(create_free_workspace)이고 여기는 안내다
  const owned = await db().from("workspaces").select("id", { count: "exact", head: true }).eq("owner_account_id", user.id).in("plan", plansWithLimit("workspace_limit")).is("deleted_at", null);
  const freeFull = (owned.count ?? 0) >= 1;

  const acc = (await db().from("accounts").select("name,email,avatar_url,avatar_animal,avatar_color").eq("id", user.id).maybeSingle()).data as
    { name: string | null; email: string; avatar_url: string | null; avatar_animal: string | null; avatar_color: string | null } | null;
  const av = avatarView(await signAvatar(acc));
  const who = (
    <div className="who">
      {av.src && <img src={av.src} alt="" style={{ background: av.bg }} />}
      <span>{acc?.name ? <><b>{acc.name}</b> · {acc.email}</> : <b>{acc?.email ?? email}</b>}</span>
      <form action="/auth/logout" method="post"><button className="so">{t(locale, "console.shell.logout")}</button></form>
    </div>
  );

  const shell = (children: React.ReactNode) => (
    <div className="ln" lang={locale}>
      <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
      <a href="/" aria-label={t(locale, "landing.nav.home")}><img className="wm" src="/brand/quiry-wordmark.svg" alt="quiry" /></a>
      {children}
    </div>
  );

  // Business 끝남(시안 WorkspaceDowngradePick): 소유 Free 가 2개 이상이면 남길 1개를 먼저 고른다. 고르기 전에는 자기 Free 워크스페이스로 들어가지 못한다
  const pick = await keepCandidates(user.id);
  if (pick.length) {
    const info = await Promise.all(pick.map(async (w) => ({
      w,
      convs: (await db().from("conversations").select("id", { count: "exact", head: true }).eq("workspace_id", w.id)).count ?? 0,
      last: ((await db().from("conversations").select("created_at").eq("workspace_id", w.id).order("created_at", { ascending: false }).limit(1).maybeSingle()).data as { created_at: string } | null)?.created_at ?? "",
    })));
    info.sort((a, b) => (b.last || "").localeCompare(a.last || "") || b.w.created_at.localeCompare(a.w.created_at)); // 자동 선택(cron)과 같은 순서: 최근 문의가 들어온 곳이 먼저
    const CHECK = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>;
    return shell(
      <main className="card pickw">
        <h1>{t(locale, "console.keep.title")}</h1>
        <p className="d">{t(locale, "console.keep.desc", { count: String(pick.length) })}</p>
        {sp.keeperr && <p className="err" role="alert" style={{ marginTop: 16 }}>{t(locale, "console.keep.error")}</p>}
        {who}
        <form action={keepWorkspaceAction}>
          <fieldset className="pk"><legend>{t(locale, "console.keep.legend", { count: String(pick.length) })}</legend>
            {info.map(({ w, convs }, i) => {
              const logo = w.theme?.logo?.light;
              return (
                <label className="opt" key={w.id}>
                  <input type="radio" name="keep" value={w.slug} defaultChecked={i === 0} />
                  <span className="rd" aria-hidden="true" />
                  <span className={`lo${!logo && i % 3 === 1 ? " alt" : !logo && i % 3 === 2 ? " alt2" : ""}`}>{logo ? <img src={logo} alt="" /> : (w.name.trim()[0] ?? "?").toUpperCase()}</span>
                  <span className="nm"><b>{w.name}{i === 0 && <span className="tag">{t(locale, "console.workspaces.recent")}</span>}</b>
                    <span>{t(locale, "console.keep.meta", { widgets: String(w.widgets?.[0]?.count ?? 0), members: String(w.memberships?.[0]?.count ?? 0), convs: convs.toLocaleString(locale === "en" ? "en-US" : "ko-KR") })}</span></span>
                </label>
              );
            })}
          </fieldset>
          <div className="lockinfo"><b>{t(locale, "console.keep.lockTitle")}</b>
            <ul>{[1, 2, 3, 4].map((n) => <li key={n}>{CHECK}<span>{t(locale, `console.keep.lock${n}`)}</span></li>)}</ul>
          </div>
          <KeepSubmit initial={info[0].w.slug} labels={Object.fromEntries(info.map(({ w }) => [w.slug, t(locale, "console.keep.submit", { name: w.name, ro: ro(w.name, locale) })]))} />
        </form>
        <p className="foot mt">{t(locale, "console.keep.partner")} <Inquiry label={t(locale, "console.keep.inquiry")} spot="downgrade_pick" /></p>
      </main>,
    );
  }

  // 첫 설치(시안 WorkspaceStart): 방금 만든 워크스페이스의 위젯 설치 안내. 내 워크스페이스일 때만 그린다
  const [setupWs, setupKey] = (sp.setup ?? "").split("/");
  const setupW = list.find((w) => w.slug === setupWs);
  if (setupW && setupKey) {
    const w = (await db().from("widgets").select("name,key").eq("workspace_id", setupW.id).eq("key", setupKey).maybeSingle()).data as { name: string; key: string } | null;
    if (w) {
      const code = installCode(setupW.slug, w.key);
      return shell(
        <main className="card wide">
          <h1>{t(locale, "console.start.setupTitle")}</h1>
          <p className="d">{t(locale, "console.start.setupDesc")}</p>
          <Setup locale={locale} ws={setupW.slug} widget={w.key} host={w.name} code={code} inbox={`/console/${setupW.slug}/inbox`} />
        </main>,
      );
    }
  }

  // 시작하기(시안 WorkspaceNone): 워크스페이스가 없거나 선택 화면에서 새로 만들 때. 서버가 Free 제한을 다시 확인한다
  if ((!list.length || sp.new) && !freeFull) {
    return shell(
      <main className="card">
        <h1>{t(locale, "console.start.title")}</h1>
        {who}
        {!list.length && <TrackOnMount name="signup_start" />}
        <StartForm locale={locale} linkUrl={lu ?? undefined} />
        <p className="plan"><span className="tag">Free</span>{t(locale, "console.start.plan")}</p>
        <div className="sep" />
        <div className="foot">{t(locale, "console.start.invited")} <form action="/auth/logout" method="post" style={{ display: "inline" }}><button className="lk">{t(locale, "console.start.invitedLink")}</button></form></div>
      </main>,
    );
  }
  // 위젯 수는 위 조회에 같이 왔고, 안 읽은 수는 이 워크스페이스들의 안 읽은 대화를 한 번에 센다
  const open = list.filter((w) => !w.locked_at), lockedList = list.filter((w) => w.locked_at);
  // 잠긴 워크스페이스(시안 WorkspacePickLocked)는 들어가지 못하고 내보내기만 된다. 소유자가 아니면 내보내기 권한이 있을 때만 버튼이 보인다
  const canExport = new Map<string, boolean>();
  for (const w of lockedList) {
    if (w.owner_account_id === user.id) { canExport.set(w.id, true); continue; }
    const keys = await rpc<unknown[]>("account_permissions", { p_account: user.id, p_ws: w.id });
    canExport.set(w.id, keys.some((k) => (typeof k === "string" ? k : (k as { account_permissions: string }).account_permissions) === "workspace.export"));
  }
  const { data: un } = await db().from("conversations").select("workspaces!inner(slug)").neq("status", "closed").gt("operator_unread_count", 0).in("workspaces.slug", open.map((w) => w.slug));
  const unread = new Map<string, number>();
  for (const r of (un ?? []) as unknown as { workspaces: { slug: string } }[]) unread.set(r.workspaces.slug, (unread.get(r.workspaces.slug) ?? 0) + 1);
  const last = store.get("q_last_ws")?.value;

  return (
    <div className="ln" lang={locale}>
      <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
      <a href="/" aria-label={t(locale, "landing.nav.home")}><img className="wm" src="/brand/quiry-wordmark.svg" alt="quiry" /></a>
      <main className={lockedList.length ? "card pickw" : "card"}>
        <h1>{t(locale, "console.workspaces.title")}</h1>
        <p className="d">{t(locale, "console.workspaces.desc")}</p>
        {sp.denied && <p className="err" role="alert" style={{ marginTop: 16 }}>{t(locale, "console.workspaces.denied")}</p>}
        {who}
        <ul className="ws" aria-label={t(locale, "console.workspaces.list")}>
          {open.map((w, i) => {
            const n = unread.get(w.slug) ?? 0;
            const logo = w.theme?.logo?.light;
            return (
              <li key={w.slug}>
                <a href={enter(w.slug)}>
                  <span className={`lo${!logo && i % 2 ? " alt" : ""}`}>{logo ? <img src={logo} alt="" /> : (w.name.trim()[0] ?? "?").toUpperCase()}</span>
                  <span className="nm"><b>{w.name}{w.slug === last && <span className="tag">{t(locale, "console.workspaces.recent")}</span>}</b><span>{tn(locale, "console.workspaces.widgets", w.widgets?.[0]?.count ?? 0)}</span></span>
                  {n > 0 && <span className="new" aria-label={tn(locale, "console.workspaces.unread", n)}>{n}</span>}
                  {ARROW}
                </a>
              </li>
            );
          })}
          {lockedList.map((w) => (
            <li key={w.slug}>
              <div className="row">
                <span className="lo lock" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg></span>
                <span className="nm"><b>{w.name}<span className="tag lk">{t(locale, "console.workspaces.locked")}</span></b><span>{t(locale, "console.workspaces.lockedDesc")}</span></span>
                {canExport.get(w.id) && <ExportButton ws={w.slug} name={w.name} label={t(locale, "console.workspaces.export")} className="ex" />}
              </div>
            </li>
          ))}
          <li>
            {/* 시안 WorkspacePick: 칸이 버튼이다. Free 로 이미 1개를 소유했으면 만들기 대신 Business 안내(WorkspacePickLimit) */}
            {freeFull
              ? <a className="add" href="/console?limit=1" role="button" aria-haspopup="dialog"><span className="lo" aria-hidden="true">{PLUS}</span><span className="nm"><b>{t(locale, "console.workspaces.add")}</b><span>{t(locale, "console.workspaces.addFull")}</span></span></a>
              : <a className="add" href="/console?new=1"><span className="lo" aria-hidden="true">{PLUS}</span><span className="nm"><b>{t(locale, "console.workspaces.add")}</b><span>{t(locale, "console.workspaces.addFree")}</span></span>{ARROW}</a>}
          </li>
        </ul>
        {lockedList.length > 0 && <p className="locknote">{t(locale, "console.workspaces.lockNote")} · <Inquiry label={t(locale, "console.keep.inquiry")} spot="workspace_locked" /></p>}
      </main>
      {sp.limit && freeFull && <PartnerDialog locale={locale} kind="workspace" closeHref="/console" login />}
    </div>
  );
}
