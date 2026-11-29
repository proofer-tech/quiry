import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { isLocale, t, tn } from "@/lib/i18n";
import { anonLocale } from "@/lib/locale";
import { currentUser } from "@/lib/console-auth";
import { avatarView } from "@/lib/avatar";
import { signAvatar } from "@/lib/avatar-sign";
import { db } from "@/lib/db";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import "@/app/login/login.css";

export const dynamic = "force-dynamic";

type Ws = { slug: string; name: string; theme: { logo?: { light?: string } } | null; widgets: { count: number }[] };

const ARROW = <svg className="chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>;

// 콘솔 입구: 들어갈 곳이 하나면 바로, 둘 이상이면 선택 카드(시안 WorkspacePick), 없으면 안내 카드(WorkspaceNone)
export default async function ConsoleHome({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const sp = await searchParams;
  const store = await cookies();
  const c = store.get("q_locale")?.value;
  const locale = isLocale(c) ? c : anonLocale((await headers()).get("accept-language"));
  const user = await currentUser();
  if (!user) redirect("/login?next=/console");
  const email = (user.email ?? "").toLowerCase();

  // 소유 + 멤버십을 한 번에 가져오므로 같은 워크스페이스가 두 번 세어지지 않는다
  const mem = await db().from("memberships").select("workspace_id").eq("account_id", user.id).eq("status", "active");
  const ids = (mem.data ?? []).map((m) => m.workspace_id as string);
  const q = db().from("workspaces").select("slug,name,theme,widgets(count)").order("name");
  const { data } = await (ids.length ? q.or(`owner_account_id.eq.${user.id},id.in.(${ids.join(",")})`) : q.eq("owner_account_id", user.id));
  const list = (data ?? []) as unknown as Ws[];

  if (list.length === 1 && !sp.denied) redirect(`/console/${list[0].slug}/inbox`);
  if (!list.length && !sp.denied) {
    // 초대는 워크스페이스에 들어갈 때 수락되므로 받은 초대가 있으면 그 곳으로 보낸다
    if (email) {
      const inv = await db().from("invitations").select("workspaces(slug)").eq("email", email).is("accepted_at", null).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(1).maybeSingle();
      const slug = (inv.data as unknown as { workspaces: { slug: string } | null } | null)?.workspaces?.slug;
      if (slug) redirect(`/console/${slug}/inbox`);
    }
    // 소유자 지정 전 첫 로그인: OWNER_EMAIL 만 proofer 로 가서 console-auth 가 소유자로 지정한다
    if (email && email === (process.env.OWNER_EMAIL ?? "").toLowerCase()) redirect("/console/proofer/inbox");
  }

  const acc = (await db().from("accounts").select("name,email,avatar_url,avatar_animal,avatar_color").eq("id", user.id).maybeSingle()).data as
    { name: string | null; email: string; avatar_url: string | null; avatar_animal: string | null; avatar_color: string | null } | null;
  const av = avatarView(await signAvatar(acc));
  const who = (
    <div className="who">
      {av.src && <img src={av.src} alt="" style={{ background: av.bg }} />}
      <span><b>{acc?.name ?? email}</b> · {acc?.email ?? email}</span>
    </div>
  );
  const other = (cls: string) => <form action="/auth/logout" method="post"><button className={cls}>{t(locale, "console.workspaces.other")}</button></form>;

  if (!list.length) {
    return (
      <div className="ln" lang={locale}>
        <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
        <a href="/" aria-label={t(locale, "landing.nav.home")}><img className="wm" src="/brand/quiry-wordmark.svg" alt="quiry" /></a>
        <main className="card">
          <div className="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" /><path d="M9 21v-6h6v6" /></svg></div>
          <h1>{t(locale, "console.workspaces.noneTitle")}</h1>
          <p className="d">{t(locale, "console.workspaces.noneDesc")}</p>
          {who}
          <div className="f">{other("btn line")}</div>
        </main>
        <p className="foot">{t(locale, "console.workspaces.first")} <a href="/#contact">{t(locale, "console.workspaces.firstLink")}</a></p>
      </div>
    );
  }

  // 위젯 수는 위 조회에 같이 왔고, 안 읽은 수는 이 워크스페이스들의 안 읽은 대화를 한 번에 센다
  const { data: un } = await db().from("conversations").select("workspaces!inner(slug)").neq("status", "closed").gt("operator_unread_count", 0).in("workspaces.slug", list.map((w) => w.slug));
  const unread = new Map<string, number>();
  for (const r of (un ?? []) as unknown as { workspaces: { slug: string } }[]) unread.set(r.workspaces.slug, (unread.get(r.workspaces.slug) ?? 0) + 1);
  const last = store.get("q_last_ws")?.value;

  return (
    <div className="ln" lang={locale}>
      <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
      <a href="/" aria-label={t(locale, "landing.nav.home")}><img className="wm" src="/brand/quiry-wordmark.svg" alt="quiry" /></a>
      <main className="card">
        <h1>{t(locale, "console.workspaces.title")}</h1>
        <p className="d">{t(locale, "console.workspaces.desc")}</p>
        {sp.denied && <p className="err" role="alert" style={{ marginTop: 16 }}>{t(locale, "console.workspaces.denied")}</p>}
        {who}
        <ul className="ws" aria-label={t(locale, "console.workspaces.list")}>
          {list.map((w, i) => {
            const n = unread.get(w.slug) ?? 0;
            const logo = w.theme?.logo?.light;
            return (
              <li key={w.slug}>
                <a href={`/console/${w.slug}/inbox`}>
                  <span className={`lo${!logo && i % 2 ? " alt" : ""}`}>{logo ? <img src={logo} alt="" /> : (w.name.trim()[0] ?? "?").toUpperCase()}</span>
                  <span className="nm"><b>{w.name}{w.slug === last && <span className="tag">{t(locale, "console.workspaces.recent")}</span>}</b><span>{tn(locale, "console.workspaces.widgets", w.widgets?.[0]?.count ?? 0)}</span></span>
                  {n > 0 && <span className="new" aria-label={tn(locale, "console.workspaces.unread", n)}>{n}</span>}
                  {ARROW}
                </a>
              </li>
            );
          })}
        </ul>
        <div className="sep" />
        <div className="out">{other("lk")}</div>
      </main>
    </div>
  );
}
