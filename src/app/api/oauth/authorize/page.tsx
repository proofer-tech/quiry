import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { isLocale, t } from "@/lib/i18n";
import { anonLocale } from "@/lib/locale";
import { currentUser, requireAccount } from "@/lib/console-auth";
import { permLabel } from "@/lib/permission-hints";
import { audit } from "@/lib/settings";
import { db, must } from "@/lib/db";
import { CODE_TTL, MCP_KEYS, clientOf, inSec, rand, sha } from "@/lib/oauth";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import "@/app/login/login.css";

export const dynamic = "force-dynamic";

// MCP OAuth 인가 화면(로그인 카드 재사용). 콘솔 로그인 세션이 없으면 로그인 뒤 이 주소로 돌아온다.
// 워크스페이스를 고르고(?ws=) 권한 키를 동의하면 code 와 state 로 redirect 한다.
type SP = { client_id?: string; redirect_uri?: string; response_type?: string; state?: string; code_challenge?: string; code_challenge_method?: string; ws?: string };

function to(uri: string, p: Record<string, string | undefined>) {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(p)) if (v !== undefined) u.searchParams.set(k, v);
  return u.toString();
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
  const q = db().from("workspaces").select("id,slug,name").is("deleted_at", null).order("name");
  const { data } = await (ids.length ? q.or(`owner_account_id.eq.${user.id},id.in.(${ids.join(",")})`) : q.eq("owner_account_id", user.id));
  const list = ((data ?? []) as { id: string; slug: string; name: string }[]).filter((w) => !cl.workspace_id || w.id === cl.workspace_id); // 사전 등록 클라이언트는 만든 워크스페이스에만
  const ws = list.find((w) => w.slug === sp.ws) ?? (list.length === 1 ? list[0] : null);

  if (!ws) {
    return shell(<>
      <h1>{t(locale, "oauth.authorize.pickTitle", { app })}</h1>
      <p className="d">{t(locale, list.length ? "oauth.authorize.pick" : "oauth.authorize.none")}</p>
      <div className="f">{list.map((w) => <a key={w.slug} className="btn line" href={`${here}&ws=${encodeURIComponent(w.slug)}`}>{w.name}</a>)}</div>
    </>);
  }

  const ctx = await requireAccount(ws.slug, here);
  const perms = must(await db().from("permissions").select("key,description").in("key", MCP_KEYS).order("key")) as { key: string; description: string }[];
  const mine = perms.filter((p) => ctx.can(p.key));

  async function decide(f: FormData) {
    "use server";
    const cl2 = await clientOf(f.get("client_id"));
    const uri = f.get("redirect_uri"), state = (f.get("state") as string) || undefined, ch = f.get("code_challenge");
    if (!cl2 || typeof uri !== "string" || !cl2.redirect_uris.includes(uri) || typeof ch !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(ch)) redirect("/console");
    if (f.get("deny")) redirect(to(uri, { error: "access_denied", state }));
    const c2 = await requireAccount(String(f.get("ws")), here);
    if (cl2.workspace_id && cl2.workspace_id !== c2.workspace.id) redirect("/console");
    const keys = MCP_KEYS.filter((k) => f.getAll("k").includes(k) && c2.can(k));
    if (!keys.length) redirect(here);
    const code = rand("qoc_");
    must(await db().from("oauth_codes").insert({ code_hash: sha(code), client_id: cl2.client_id, redirect_uri: uri, code_challenge: ch,
      workspace_id: c2.workspace.id, account_id: c2.account.id, permission_keys: keys, expires_at: inSec(CODE_TTL) }).select("code_hash"));
    await audit(c2, "oauth.authorized", "oauth_client", cl2.client_id, { client_name: cl2.client_name, permission_keys: keys });
    redirect(to(uri, { code, state }));
  }

  return shell(<>
    <h1>{t(locale, "oauth.authorize.title", { app })}</h1>
    <p className="d">{t(locale, "oauth.authorize.desc", { app, workspace: ws.name })}</p>
    {mine.length ? (
      <form className="f" action={decide}>
        {["client_id", "redirect_uri", "state", "code_challenge"].map((k) => <input key={k} type="hidden" name={k} value={(sp as Record<string, string | undefined>)[k] ?? ""} />)}
        <input type="hidden" name="ws" value={ws.slug} />
        {mine.map((p) => <label key={p.key} className="lbl"><input type="checkbox" name="k" value={p.key} defaultChecked /> {permLabel(locale, p.key, p.description)}</label>)}
        <button className="btn">{t(locale, "oauth.authorize.allow")}</button>
        <button className="btn line" name="deny" value="1">{t(locale, "oauth.authorize.deny")}</button>
      </form>
    ) : <p className="d">{t(locale, "oauth.authorize.noPerm")}</p>}
    {list.length > 1 && <p className="foot" style={{ marginTop: 20 }}><a href={here.replace(/&ws=[^&]*/, "")}>{t(locale, "oauth.authorize.otherWs")}</a></p>}
  </>);
}
