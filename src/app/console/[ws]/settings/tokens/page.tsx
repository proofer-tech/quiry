import { redirect } from "next/navigation";
import { INTL_LOCALE, t, tn } from "@/lib/i18n";
import { permHint, permLabel } from "@/lib/permission-hints";
import { rand, sha } from "@/lib/oauth";
import { db, must } from "@/lib/db";
import { areaLabel, audit, done, newApiToken, settingsCtx, sha256, str } from "@/lib/settings";
import TokenCreate, { CopyCmd, OAuthClientCreate } from "./TokenCreate";
import { baseUrl } from "@/lib/base-url";

export const dynamic = "force-dynamic";

type Tok = { id: string; name: string; permission_keys: string[]; last_used_at: string | null; revoked_at: string | null; created_at: string; creator: { email: string } | null };
const BASE = baseUrl();

export default async function Tokens({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await settingsCtx(ws, "api_token.manage", "settings/tokens");
  const [lr, pr] = await Promise.all([
    db().from("api_tokens").select("id,name,permission_keys,last_used_at,revoked_at,created_at,creator:accounts(email)")
      .eq("workspace_id", ctx.workspace.id).order("created_at", { ascending: false }),
    db().from("permissions").select("key,area,description").order("key"),
  ]);
  const list = must(lr) as unknown as Tok[];
  const apps = must(await db().from("oauth_tokens").select("id,permission_keys,last_used_at,revoked_at,created_at,refresh_expires_at,client:oauth_clients(client_name),account:accounts(email)")
    .eq("workspace_id", ctx.workspace.id).is("revoked_at", null).gt("refresh_expires_at", new Date().toISOString()).order("created_at", { ascending: false })) as unknown as
    { id: string; permission_keys: string[]; last_used_at: string | null; created_at: string; client: { client_name: string | null } | null; account: { email: string } | null }[];
  const perms = must(pr) as { key: string; area: string; description: string }[];

  const cmd = `claude mcp add --transport http quiry ${BASE}/api/mcp --header "Authorization: Bearer ${t(ctx.locale, "settings.tokens.tokenPlaceholder")}"`;
  const desc = new Map(perms.map((p) => [p.key, permLabel(ctx.locale, p.key, p.description)]));

  async function create(name: string, keys: string[]): Promise<{ token?: string; error?: string }> {
    "use server";
    const c = await settingsCtx(ws, "api_token.manage", "settings/tokens");
    const n = name.trim().slice(0, 60);
    if (!n) return { error: t(c.locale, "settings.tokens.errorName") };
    // 만드는 사람이 가진 권한까지만 줄 수 있다
    const allowed = keys.filter((k) => c.can(k));
    if (!allowed.length) return { error: t(c.locale, "settings.tokens.errorPerms") };
    const token = newApiToken();
    const r = must(await db().from("api_tokens").insert({
      workspace_id: c.workspace.id, name: n, token_hash: sha256(token), permission_keys: allowed, created_by: c.account.id,
    }).select("id").single()) as { id: string };
    await audit(c, "api_token.created", "api_token", r.id, { name: n, permission_keys: allowed });
    done(ws, "tokens");
    return { token };
  }

  async function revoke(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "api_token.manage", "settings/tokens");
    const id = str(f, "id", 40);
    await db().from("api_tokens").update({ revoked_at: new Date().toISOString() }).eq("id", id).eq("workspace_id", c.workspace.id).is("revoked_at", null);
    await audit(c, "api_token.revoked", "api_token", id);
    done(ws, "tokens");
    redirect(`/console/${ws}/settings/tokens`);
  }

  const clients = must(await db().from("oauth_clients").select("client_id,client_name,client_secret_hash,created_at")
    .eq("workspace_id", ctx.workspace.id).is("revoked_at", null).order("created_at", { ascending: false })) as { client_id: string; client_name: string | null; client_secret_hash: string | null; created_at: string }[];

  async function createClient(name: string, secret: boolean): Promise<{ clientId?: string; secret?: string; error?: string }> {
    "use server";
    const c = await settingsCtx(ws, "api_token.manage", "settings/tokens");
    const n = name.trim().slice(0, 60);
    if (!n) return { error: t(c.locale, "settings.tokens.errorName") };
    const sec = secret ? rand("qos_") : null;
    const r = must(await db().from("oauth_clients").insert({
      client_name: n, redirect_uris: ["https://claude.ai/api/mcp/auth_callback"], workspace_id: c.workspace.id, created_by: c.account.id, client_secret_hash: sec ? sha(sec) : null,
    }).select("client_id").single()) as { client_id: string };
    await audit(c, "oauth_client.created", "oauth_client", r.client_id, { name: n, secret: !!sec });
    done(ws, "tokens");
    return { clientId: r.client_id, secret: sec ?? undefined };
  }

  async function revokeClient(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "api_token.manage", "settings/tokens");
    const id = str(f, "id", 40);
    const r = must(await db().from("oauth_clients").update({ revoked_at: new Date().toISOString() }).eq("client_id", id).eq("workspace_id", c.workspace.id).is("revoked_at", null).select("client_id")) as unknown[];
    if (r.length) await db().from("oauth_tokens").update({ revoked_at: new Date().toISOString() }).eq("client_id", id).is("revoked_at", null);
    await audit(c, "oauth_client.revoked", "oauth_client", id);
    done(ws, "tokens");
    redirect(`/console/${ws}/settings/tokens`);
  }

  async function revokeApp(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "api_token.manage", "settings/tokens");
    const id = str(f, "id", 40);
    await db().from("oauth_tokens").update({ revoked_at: new Date().toISOString() }).eq("id", id).eq("workspace_id", c.workspace.id).is("revoked_at", null);
    await audit(c, "oauth_token.revoked", "oauth_token", id);
    done(ws, "tokens");
    redirect(`/console/${ws}/settings/tokens`);
  }

  const T = (key: string, vars?: Record<string, string | number>) => t(ctx.locale, key, vars);
  return (
    <>
      <header className="q-head">
        <div>
          <h1>{T("settings.nav.tokens")}</h1>
        </div>
      </header>
      <section className="q-sec">
        <div className="q-sech"><h2>{T("settings.tokens.mcp")}</h2><CopyCmd text={cmd} label={T("settings.tokens.copyCommand")} copiedLabel={T("common.copied")} /></div>
        <code className="q-code">{cmd}</code>
      </section>
      <TokenCreate create={create} locale={ctx.locale} perms={perms.filter((p) => ctx.can(p.key)).map((p) => ({ ...p, description: permLabel(ctx.locale, p.key, p.description), hint: permHint(ctx.locale, p.key) ?? null, areaLabel: areaLabel(ctx.locale, p.area) }))} />
      <section className="q-sec">
        <h2>{T("settings.tokens.list")}</h2>
        {list.length === 0 ? <p className="q-muted">{T("settings.tokens.empty")}</p> : (
          <div className="q-table-wrap">
            <table className="q-table" style={{ minWidth: 640 }}>
              <thead><tr><th>{T("common.name")}</th><th>{T("settings.tokens.permissions")}</th><th>{T("settings.tokens.lastUsed")}</th><th><span className="sr-only">{T("settings.notifications.colActions")}</span></th></tr></thead>
              <tbody>
                {list.map((tk) => (
                  <tr key={tk.id} style={{ opacity: tk.revoked_at ? 0.5 : 1 }}>
                    <td><b>{tk.name}</b><br /><span className="q-muted q-num">{tk.creator?.email} · {new Date(tk.created_at).toLocaleDateString(INTL_LOCALE[ctx.locale])}</span></td>
                    <td><span className="q-muted">{tn(ctx.locale, "settings.tokens.permCount", tk.permission_keys.length)}</span> <span className="q-kc">{tk.permission_keys.slice(0, 2).map((k) => desc.get(k) ?? T("settings.tokens.unknownPerm")).join(", ")}{tk.permission_keys.length > 2 ? ` ${T("settings.tokens.andMore")}` : ""}</span></td>
                    <td className="q-muted q-num">{tk.last_used_at ? new Date(tk.last_used_at).toLocaleString(INTL_LOCALE[ctx.locale]) : T("common.none")}</td>
                    <td style={{ textAlign: "right" }}>{tk.revoked_at ? <span className="q-chip dot">{T("settings.tokens.revoked")}</span> : <form action={revoke}><input type="hidden" name="id" value={tk.id} /><button className="q-btn danger xs">{T("settings.tokens.revoke")}</button></form>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <OAuthClientCreate create={createClient} locale={ctx.locale} />
      {clients.length > 0 && (
        <section className="q-sec">
          <h2>{T("settings.tokens.oauthClients")}</h2>
          <div className="q-table-wrap">
            <table className="q-table" style={{ minWidth: 640 }}>
              <thead><tr><th>{T("common.name")}</th><th>{T("settings.tokens.oauthClientId")}</th><th><span className="sr-only">{T("settings.notifications.colActions")}</span></th></tr></thead>
              <tbody>
                {clients.map((k) => (
                  <tr key={k.client_id}>
                    <td><b>{k.client_name}</b><br /><span className="q-muted q-num">{new Date(k.created_at).toLocaleDateString(INTL_LOCALE[ctx.locale])}{k.client_secret_hash ? "" : ` · ${T("settings.tokens.oauthPublic")}`}</span></td>
                    <td className="q-num"><code>{k.client_id}</code></td>
                    <td style={{ textAlign: "right" }}><form action={revokeClient}><input type="hidden" name="id" value={k.client_id} /><button className="q-btn danger xs">{T("settings.tokens.revoke")}</button></form></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <section className="q-sec">
        <h2>{T("settings.tokens.oauth")}</h2>
        {apps.length === 0 ? <p className="q-muted">{T("settings.tokens.oauthEmpty")}</p> : (
          <div className="q-table-wrap">
            <table className="q-table" style={{ minWidth: 640 }}>
              <thead><tr><th>{T("common.name")}</th><th>{T("settings.tokens.permissions")}</th><th>{T("settings.tokens.lastUsed")}</th><th><span className="sr-only">{T("settings.notifications.colActions")}</span></th></tr></thead>
              <tbody>
                {apps.map((a) => (
                  <tr key={a.id}>
                    <td><b>{a.client?.client_name ?? T("oauth.authorize.unnamed")}</b><br /><span className="q-muted q-num">{a.account?.email} · {new Date(a.created_at).toLocaleDateString(INTL_LOCALE[ctx.locale])}</span></td>
                    <td><span className="q-muted">{tn(ctx.locale, "settings.tokens.permCount", a.permission_keys.length)}</span></td>
                    <td className="q-muted q-num">{a.last_used_at ? new Date(a.last_used_at).toLocaleString(INTL_LOCALE[ctx.locale]) : T("common.none")}</td>
                    <td style={{ textAlign: "right" }}><form action={revokeApp}><input type="hidden" name="id" value={a.id} /><button className="q-btn danger xs">{T("settings.tokens.revoke")}</button></form></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
