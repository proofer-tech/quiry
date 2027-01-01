import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { isLocale, t } from "@/lib/i18n";
import { anonLocale } from "@/lib/locale";
import { brandedMeta } from "@/lib/host-brand";
import { currentUser, requireAccount } from "@/lib/console-auth";
import { permLabel } from "@/lib/permission-hints";
import { INTL_LOCALE } from "@/lib/i18n";
import TokenPick from "./TokenPick";
import { audit } from "@/lib/settings";
import { db, must } from "@/lib/db";
import { CODE_TTL, clientOf, inSec, rand, sha } from "@/lib/oauth";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import "@/app/login/login.css";

export const dynamic = "force-dynamic";

// MCP OAuth 인가 화면(로그인 카드 재사용). 콘솔 로그인 세션이 없으면 로그인 뒤 이 주소로 돌아온다.
// 워크스페이스를 고르고(?ws=) API 토큰을 고르면 code 와 state 로 redirect 한다.
type SP = { client_id?: string; redirect_uri?: string; response_type?: string; state?: string; code_challenge?: string; code_challenge_method?: string; ws?: string; token?: string };

function to(uri: string, p: Record<string, string | undefined>) {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(p)) if (v !== undefined) u.searchParams.set(k, v);
  return u.toString();
}

// 화면과 같은 언어로 서비스 이름을 붙인다(루트 틀은 계정 언어를 따른다)
export async function generateMetadata(): Promise<Metadata> {
  const c = (await cookies()).get("q_locale")?.value, h = await headers();
  return brandedMeta(null, h.get("host"), isLocale(c) ? c : anonLocale(h.get("accept-language")));
}

export default async function Authorize({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const store = await cookies();
  const c = store.get("q_locale")?.value;
  const locale = isLocale(c) ? c : anonLocale((await headers()).get("accept-language"));
  const shell = (body: React.ReactNode) => (
    <div className="ln" lang={locale}>
      <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
      <a href="/" aria-label={t(locale, "landing.nav.home")}><img className="wm" src="/brand/quiry-wordmark.svg" alt="quiry" /></a>
      <main className="card">{body}</main>
    </div>
  );

  const cl = await clientOf(sp.client_id);
  const ok = cl && typeof sp.redirect_uri === "string" && cl.redirect_uris.includes(sp.redirect_uri)
    && sp.response_type === "code" && sp.code_challenge_method === "S256" && /^[A-Za-z0-9_-]{43}$/.test(sp.code_challenge ?? "");
  if (!ok) return shell(<><h1>{t(locale, "oauth.authorize.invalidTitle")}</h1><p className="d">{t(locale, "oauth.authorize.invalid")}</p></>);

  const here = `/api/oauth/authorize?${new URLSearchParams(Object.entries(sp).filter(([, v]) => typeof v === "string") as [string, string][])}`;
  const user = await currentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(here)}`);
  const app = cl.client_name ?? t(locale, "oauth.authorize.unnamed");

  // 들어갈 수 있는 워크스페이스(콘솔 입구와 같은 조회)
  const mem = await db().from("memberships").select("workspace_id").eq("account_id", user.id).eq("status", "active");
  const ids = (mem.data ?? []).map((m) => m.workspace_id as string);
  const q = db().from("workspaces").select("id,slug,name,theme").is("deleted_at", null).order("name");
  const { data } = await (ids.length ? q.or(`owner_account_id.eq.${user.id},id.in.(${ids.join(",")})`) : q.eq("owner_account_id", user.id));
  const list = ((data ?? []) as { id: string; slug: string; name: string; theme: { logo?: { light?: string } } | null }[]).filter((w) => !cl.workspace_id || w.id === cl.workspace_id); // 사전 등록 클라이언트는 만든 워크스페이스에만
  const ws = list.find((w) => w.slug === sp.ws) ?? (list.length === 1 ? list[0] : null);

  if (!ws) {
    return shell(<>
      <h1>{t(locale, "oauth.authorize.pickTitle", { app })}</h1>
      <p className="d">{t(locale, list.length ? "oauth.authorize.pick" : "oauth.authorize.none")}</p>
      <div className="f">{list.map((w) => <a key={w.slug} className="btn line" href={`${here}&ws=${encodeURIComponent(w.slug)}`}>{w.name}</a>)}</div>
    </>);
  }

  const ctx = await requireAccount(ws.slug, here);
  // 고를 수 있는 토큰: 이 워크스페이스에서 내가 만든 폐기되지 않은 토큰만. 남의 토큰은 보이지도 고를 수도 없다.
  const mineTokens = must(await db().from("api_tokens").select("id,name,permission_keys,last_used_at,created_at").eq("workspace_id", ctx.workspace.id)
    .eq("created_by", ctx.account.id).is("revoked_at", null).order("created_at", { ascending: false })) as { id: string; name: string; permission_keys: string[]; last_used_at: string | null; created_at: string }[];
  const perms = must(await db().from("permissions").select("key,description")) as { key: string; description: string }[];
  const pdesc = new Map(perms.map((p) => [p.key, p.description]));
  const date = (d: string) => new Date(d).toLocaleDateString(INTL_LOCALE[locale], { month: "long", day: "numeric" });
  const toks = mineTokens.map((k) => {
    const keys = k.permission_keys.filter((x) => ctx.can(x)); // 연결의 권한은 계정이 지금 가진 것까지만
    return { id: k.id, name: k.name, perms: keys.map((x) => permLabel(locale, x, pdesc.get(x) ?? x)), last: k.last_used_at, created: k.created_at,
      meta: k.last_used_at ? t(locale, "oauth.authorize.tokenMeta", { count: keys.length, date: date(k.last_used_at) }) : t(locale, "oauth.authorize.tokenMetaNever", { count: keys.length }) };
  });
  // 처음 골라 둘 토큰: 토큰 화면에서 막 만들고 돌아왔으면 그 토큰, 아니면 마지막으로 쓴 토큰, 그것도 없으면 가장 최근에 만든 토큰
  const lastUsed = [...toks].filter((k) => k.last).sort((a, b) => (b.last! > a.last! ? 1 : -1))[0];
  const initial = (toks.find((k) => k.id === sp.token) ?? lastUsed ?? toks[0])?.id ?? "";
  // 토큰 화면으로 보냈다가 돌아올 주소(토큰 화면이 /api/oauth/authorize 로 시작할 때만 받는다)
  const back = `${here.replace(/&token=[^&]*/, "")}`;
  const tokensHref = `/console/${ws.slug}/settings/tokens?return=${encodeURIComponent(back)}`;
  const hidden = ["client_id", "redirect_uri", "state", "code_challenge"].map((k) => <input key={k} type="hidden" name={k} value={(sp as Record<string, string | undefined>)[k] ?? ""} />);

  async function decide(f: FormData) {
    "use server";
    const cl2 = await clientOf(f.get("client_id"));
    const uri = f.get("redirect_uri"), state = (f.get("state") as string) || undefined, ch = f.get("code_challenge");
    if (!cl2 || typeof uri !== "string" || !cl2.redirect_uris.includes(uri) || typeof ch !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(ch)) redirect("/console");
    if (f.get("deny")) redirect(to(uri, { error: "access_denied", state }));
    const c2 = await requireAccount(String(f.get("ws")), here);
    if (cl2.workspace_id && cl2.workspace_id !== c2.workspace.id) redirect("/console");
    // 받은 토큰이 이 워크스페이스의, 내가 만든, 폐기되지 않은 토큰인지 서버에서 다시 확인한다
    const tid = String(f.get("api_token_id") ?? "");
    const tk = /^[0-9a-f-]{36}$/i.test(tid) ? must(await db().from("api_tokens").select("id,name").eq("id", tid).eq("workspace_id", c2.workspace.id).eq("created_by", c2.account.id).is("revoked_at", null).maybeSingle()) as { id: string; name: string } | null : null;
    if (!tk) redirect(here);
    const code = rand("qoc_");
    must(await db().from("oauth_codes").insert({ code_hash: sha(code), client_id: cl2.client_id, redirect_uri: uri, code_challenge: ch,
      workspace_id: c2.workspace.id, account_id: c2.account.id, api_token_id: tk.id, expires_at: inSec(CODE_TTL) }).select("code_hash"));
    await audit(c2, "oauth.authorized", "oauth_client", cl2.client_id, { client_name: cl2.client_name, api_token_id: tk.id, api_token_name: tk.name });
    redirect(to(uri, { code, state }));
  }

  const logo = ws.theme?.logo?.light;
  const wsLine = (
    <div className="wsr">
      <span className="lo">{logo ? <img src={logo} alt="" /> : (ws.name.trim()[0] ?? "?").toUpperCase()}</span>
      <span><b>{ws.name}</b> {t(locale, "oauth.authorize.wsLine", { name: "" }).trim()}</span>
      {list.length > 1 && <a className="so" href={here.replace(/&ws=[^&]*/, "").replace(/&token=[^&]*/, "")}>{t(locale, "oauth.authorize.otherWs")}</a>}
    </div>
  );

  if (!toks.length) {
    return shell(<>
      <span className="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="7.5" cy="15.5" r="4.5" /><path d="m10.7 12.3 9.3-9.3M17 6l3 3M14 9l2 2" /></svg></span>
      <h1>{t(locale, "oauth.authorize.title", { app })}</h1>
      <p className="d">{t(locale, "oauth.authorize.emptyDesc", { app })}</p>
      {wsLine}
      <p className="tips">{t(locale, "oauth.authorize.emptyTips", { app })}</p>
      <form className="acts stk" action={decide}>
        {hidden}
        <input type="hidden" name="ws" value={ws.slug} />
        <a className="btn" href={tokensHref}>{t(locale, "oauth.authorize.makeToken")}</a>
        <button className="btn line" name="deny" value="1">{t(locale, "oauth.authorize.deny")}</button>
      </form>
    </>);
  }

  return shell(<>
    <h1>{t(locale, "oauth.authorize.title", { app })}</h1>
    <p className="d">{t(locale, "oauth.authorize.desc", { app })}</p>
    {wsLine}
    <form action={decide}>
      {hidden}
      <input type="hidden" name="ws" value={ws.slug} />
      <fieldset className="tks">
        <legend>{t(locale, "oauth.authorize.tokens")}</legend>
        <TokenPick tokens={toks.map(({ id, name, meta, perms }) => ({ id, name, meta, perms }))} initial={initial} extra={
          <a className="add" href={tokensHref}>
            <span className="pl"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></span>
            <b>{t(locale, "oauth.authorize.newToken")}</b><span className="sub">{t(locale, "oauth.authorize.newTokenSub")}</span>
          </a>
        } />
      </fieldset>
      <p className="hint">{t(locale, "oauth.authorize.hint", { app })}</p>
      <div className="acts stk">
        <button className="btn">{t(locale, "oauth.authorize.allow")}</button>
        <button className="btn line" name="deny" value="1">{t(locale, "oauth.authorize.deny")}</button>
      </div>
    </form>
  </>);
}
