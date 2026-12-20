import "server-only";
import { tokenUpdatePayload } from "../token-update";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db, must } from "../db";
import { rand, sha } from "../oauth";
import { withdrawAccount } from "../privacy";
import { putAvatar, removeMyPush, saveAccountProfile, saveMyPush, AVATAR_MAX } from "../account-self";
import { t as tr } from "../i18n";
import { keepWorkspace } from "../keep-free";
import { auditMcp, denied, json, mcpCtx, notFound, requireKey, T, tokOf, type Srv, type Tok } from "./guard";

// API 토큰, OAuth 클라이언트, 연결된 앱, 내 프로필, 웹 푸시, 탈퇴 도구. 콘솔 settings/tokens, settings/profile 과 같은 검사와 기록을 쓴다.
// 위험 도구라 pm 안전 규칙을 더한다:
//  - 발급 키는 호출 토큰이 지금 가진 키의 부분집합이고, 토큰 관리 키와 workspace.delete 는 MCP 로 발급하지 못한다(재귀적 권한 확장 방지)
//  - 자기 자신(또는 자기가 속한 클라이언트)은 폐기하지 못한다
//  - 비밀 값은 발급 응답에서만 한 번 보여 준다(목록과 조회는 해시도 내보내지 않는다)
const MANAGE = "api_token.manage";
export const NO_MINT = ["api_token.manage", "workspace.delete"] as const;

const bad = (text: string) => ({ isError: true, content: [{ type: "text" as const, text }] });

// 발급 요청 키 검사. 통과하면 null, 아니면 거부 응답. 키가 비면 거부한다(콘솔처럼 조용히 거르지 않고 알린다)
export function checkMintKeys(t: Pick<Tok, "keys">, keys: string[]) {
  if (!keys.length) return bad(tr("en", "settings.tokens.errorPerms"));
  const banned = keys.filter((k) => (NO_MINT as readonly string[]).includes(k));
  if (banned.length) return bad(T("mcp.error.mintForbidden", { permissions: banned.join(", ") }));
  const over = keys.filter((k) => !t.keys.has(k));
  if (over.length) return bad(T("mcp.error.mintExceeds", { permissions: over.join(", ") }));
  return null;
}

export function registerAccount(server: Srv) {
  const tool = <S extends z.ZodRawShape>(name: string, i18n: string, shape: S, fn: (a: z.infer<z.ZodObject<S>>, t: Tok) => Promise<unknown>) =>
    server.registerTool(name, { title: T(`mcp.${i18n}.title`), description: T(`mcp.${i18n}.description`), inputSchema: z.object(shape) }, (async (a: z.infer<z.ZodObject<S>>, ctx: unknown) => fn(a, tokOf(ctx))) as never);

  // ---- API 토큰 ----
  tool("list_api_tokens", "listApiTokens", {}, async (_a, t) => {
    const no = requireKey(t, MANAGE);
    if (no) return no;
    return json(must(await db().from("api_tokens").select("id,name,permission_keys,last_used_at,revoked_at,created_at,created_by").eq("workspace_id", t.workspaceId).order("created_at", { ascending: false })));
  });

  tool("create_api_token", "createApiToken", { name: z.string().max(60), permission_keys: z.array(z.string()) }, async (a, t) => {
    const no = requireKey(t, MANAGE);
    if (no) return no;
    const name = a.name.trim().slice(0, 60);
    if (!name) return bad(tr("en", "settings.tokens.errorName"));
    const keys = [...new Set(a.permission_keys)];
    const x = checkMintKeys(t, keys);
    if (x) return x;
    const token = `qry_${randomBytes(24).toString("base64url")}`;
    const r = must(await db().from("api_tokens").insert({ workspace_id: t.workspaceId, name, token_hash: sha(token), permission_keys: keys, created_by: t.accountId }).select("id").single()) as { id: string };
    await auditMcp(t, "api_token.created", "api_token", r.id, { name, permission_keys: keys });
    return json({ id: r.id, token, note: T("mcp.secret.once") });
  });

  // 토큰 권한 수정: 발급과 같은 규칙. 호출 토큰이 가진 키까지만 더하고 뺀다(못 가진 키는 그대로 둔다). 결과가 비면 거부한다
  tool("update_api_token", "updateApiToken", { id: z.string().uuid(), name: z.string().max(60).optional(), permission_keys: z.array(z.string()).max(100).optional() }, async (a, t) => {
    const no = requireKey(t, MANAGE);
    if (no) return no;
    const name = a.name?.trim();
    if (a.name !== undefined && !name) return bad(tr("en", "settings.tokens.errorName"));
    if (name === undefined && a.permission_keys === undefined) return bad(T("mcp.error.nothingToUpdate"));
    if (a.permission_keys) { const bannedOver = checkMintKeys(t, a.permission_keys); if (bannedOver) return bannedOver; }
    const cur = must(await db().from("api_tokens").select("name,permission_keys").eq("id", a.id).eq("workspace_id", t.workspaceId).is("revoked_at", null).maybeSingle()) as { name: string; permission_keys: string[] } | null;
    if (!cur) return notFound();
    const next = { name: name ?? cur.name, permission_keys: a.permission_keys ? [...cur.permission_keys.filter((k) => !t.keys.has(k)), ...new Set(a.permission_keys)] : cur.permission_keys };
    must(await db().from("api_tokens").update(next).eq("id", a.id).eq("workspace_id", t.workspaceId).is("revoked_at", null).select("id"));
    const ev = tokenUpdatePayload(cur, next);
    if (ev.changed.length) await auditMcp(t, "api_token.updated", "api_token", a.id, ev);
    return json({ ok: true, ...next });
  });

  tool("revoke_api_token", "revokeApiToken", { id: z.string().uuid() }, async (a, t) => {
    const no = requireKey(t, MANAGE);
    if (no) return no;
    if (a.id === t.tokenId) return bad(T("mcp.error.selfRevoke"));
    const r = must(await db().from("api_tokens").update({ revoked_at: new Date().toISOString() }).eq("id", a.id).eq("workspace_id", t.workspaceId).is("revoked_at", null).select("id")) as unknown[];
    if (!r.length) return notFound();
    await auditMcp(t, "api_token.revoked", "api_token", a.id);
    return json({ ok: true });
  });

  // ---- OAuth 클라이언트: 클라이언트 자체는 키를 갖지 않는다. 연결의 권한은 동의 화면에서 고른 API 토큰의 지금 권한을 따른다 ----
  tool("list_oauth_clients", "listOauthClients", {}, async (_a, t) => {
    const no = requireKey(t, MANAGE);
    if (no) return no;
    const rows = must(await db().from("oauth_clients").select("client_id,client_name,client_secret_hash,created_at").eq("workspace_id", t.workspaceId).is("revoked_at", null).order("created_at", { ascending: false })) as { client_secret_hash: string | null }[];
    return json(rows.map(({ client_secret_hash, ...c }) => ({ ...c, public: !client_secret_hash })));
  });

  tool("create_oauth_client", "createOauthClient", { name: z.string().max(60), with_secret: z.boolean().default(false) }, async (a, t) => {
    const no = requireKey(t, MANAGE);
    if (no) return no;
    const name = a.name.trim().slice(0, 60);
    if (!name) return bad(tr("en", "settings.tokens.errorName"));
    const sec = a.with_secret ? rand("qos_") : null;
    const r = must(await db().from("oauth_clients").insert({
      client_name: name, redirect_uris: ["https://claude.ai/api/mcp/auth_callback"], workspace_id: t.workspaceId, created_by: t.accountId, client_secret_hash: sec ? sha(sec) : null,
    }).select("client_id").single()) as { client_id: string };
    await auditMcp(t, "oauth_client.created", "oauth_client", r.client_id, { name, secret: !!sec });
    return json({ client_id: r.client_id, ...(sec ? { client_secret: sec, note: T("mcp.secret.once") } : {}) });
  });

  tool("revoke_oauth_client", "revokeOauthClient", { client_id: z.string().uuid() }, async (a, t) => {
    const no = requireKey(t, MANAGE);
    if (no) return no;
    // 이 클라이언트가 발급한 토큰으로 부르는 중이면 자기 폐기다
    const own = must(await db().from("oauth_tokens").select("client_id").eq("id", t.tokenId).maybeSingle()) as { client_id: string } | null;
    if (own?.client_id === a.client_id) return bad(T("mcp.error.selfRevoke"));
    const r = must(await db().from("oauth_clients").update({ revoked_at: new Date().toISOString() }).eq("client_id", a.client_id).eq("workspace_id", t.workspaceId).is("revoked_at", null).select("client_id")) as unknown[];
    if (!r.length) return notFound();
    await db().from("oauth_tokens").update({ revoked_at: new Date().toISOString() }).eq("client_id", a.client_id).is("revoked_at", null);
    await auditMcp(t, "oauth_client.revoked", "oauth_client", a.client_id);
    return json({ ok: true });
  });

  // ---- 연결된 앱(OAuth 액세스 토큰) ----
  tool("list_connected_apps", "listConnectedApps", {}, async (_a, t) => {
    const no = requireKey(t, MANAGE);
    if (no) return no;
    return json(must(await db().from("oauth_tokens").select("id,api_token_id,last_used_at,created_at,client:oauth_clients(client_name),account:accounts(email),api_token:api_tokens(name,permission_keys)")
      .eq("workspace_id", t.workspaceId).is("revoked_at", null).gt("refresh_expires_at", new Date().toISOString()).order("created_at", { ascending: false })));
  });

  tool("revoke_connected_app", "revokeConnectedApp", { id: z.string().uuid() }, async (a, t) => {
    const no = requireKey(t, MANAGE);
    if (no) return no;
    if (a.id === t.tokenId) return bad(T("mcp.error.selfRevoke"));
    const r = must(await db().from("oauth_tokens").update({ revoked_at: new Date().toISOString() }).eq("id", a.id).eq("workspace_id", t.workspaceId).is("revoked_at", null).select("id")) as unknown[];
    if (!r.length) return notFound();
    await auditMcp(t, "oauth_token.revoked", "oauth_token", a.id);
    return json({ ok: true });
  });

  // ---- 내 프로필: 토큰 소유 계정 본인만. 키는 필요 없다(콘솔도 로그인만 본다) ----
  tool("get_my_profile", "getMyProfile", {}, async (_a, t) => {
    const { account, workspace } = await mcpCtx(t);
    return json({ name: account.name, email: account.email, locale: account.locale, avatar_animal: account.avatar_animal, avatar_color: account.avatar_color, photo: account.avatar_url, workspace: workspace.slug });
  });

  tool("upload_avatar", "uploadAvatar", { content_type: z.enum(["image/png", "image/jpeg", "image/webp"]), data_base64: z.string() }, async (a, t) => {
    if (a.data_base64.length > Math.ceil(AVATAR_MAX / 3) * 4 + 4) return bad(tr("en", "settings.profile.photoSize"));
    const r = await putAvatar(await mcpCtx(t), a.content_type, Buffer.from(a.data_base64, "base64"));
    return "error" in r ? bad(r.error) : json({ ok: true, url: r.url, note: T("mcp.uploadAvatar.next") });
  });

  tool("save_my_profile", "saveMyProfile", {
    name: z.string(), animal: z.string(), color: z.string(), locale: z.string().default("ko"), photo: z.string().default(""),
  }, async (a, t) => {
    const error = await saveAccountProfile(await mcpCtx(t), a);
    return error ? bad(error) : json({ ok: true });
  });

  // ---- 웹 푸시 구독 ----
  tool("subscribe_web_push", "subscribeWebPush", {
    subscription: z.object({ endpoint: z.string().url(), keys: z.object({ p256dh: z.string(), auth: z.string() }) }).passthrough(), label: z.string().max(200).optional(),
  }, async (a, t) => {
    const no = requireKey(t, "notification.subscribe.self");
    if (no) return no;
    const err = await saveMyPush(t.workspaceId, t.accountId, a.subscription, a.label ?? null);
    return err ? bad(err) : json({ ok: true });
  });

  tool("unsubscribe_web_push", "unsubscribeWebPush", { endpoint: z.string().url() }, async (a, t) => {
    const no = requireKey(t, "notification.subscribe.self");
    if (no) return no;
    await removeMyPush(t.workspaceId, t.accountId, a.endpoint);
    return json({ ok: true });
  });

  // ---- 내 워크스페이스와 남길 1개 고르기: 토큰 소유 계정 본인만(Business 가 끝나 소유 Free 가 2개 이상일 때). 키는 필요 없고 DB 함수가 소유를 확인한다 ----
  tool("list_my_workspaces", "listMyWorkspaces", {}, async (_a, t) => {
    const rows = must(await db().from("workspaces").select("slug,name,plan,locked_at,keep_required_at,owner_account_id").eq("owner_account_id", t.accountId).is("deleted_at", null).order("name")) as
      { slug: string; name: string; plan: string; locked_at: string | null; keep_required_at: string | null }[];
    return json(rows.map((w) => ({ slug: w.slug, name: w.name, plan: w.plan, locked: !!w.locked_at, keep_required: !!w.keep_required_at })));
  });

  tool("keep_workspace", "keepWorkspace", { workspace: z.string() }, async (a, t) => {
    const ws = must(await db().from("workspaces").select("id,slug").eq("slug", a.workspace).eq("owner_account_id", t.accountId).maybeSingle()) as { id: string; slug: string } | null;
    if (!ws) return notFound();
    try { await keepWorkspace(t.accountId, ws.id, "mcp"); } catch (e) {
      if ((e as { message?: string }).message?.includes("not_keepable")) return bad("not_keepable: this workspace is not waiting to be kept.");
      throw e;
    }
    return json({ ok: true, kept: ws.slug });
  });

  // ---- 탈퇴: 토큰 소유 계정 본인만. confirm_email 이 계정 이메일과 같아야 하고, 워크스페이스를 소유한 계정은 콘솔처럼 막힌다 ----
  tool("delete_my_account", "deleteMyAccount", { confirm_email: z.string() }, async (a, t) => {
    const { account } = await mcpCtx(t);
    if (a.confirm_email.trim().toLowerCase() !== account.email.toLowerCase()) return bad(T("mcp.error.confirmEmail"));
    const r = await withdrawAccount(t.accountId);
    if ("blocked" in r) return bad(T("mcp.error.ownerBlocked", { workspaces: r.blocked.map((w) => w.slug).join(", ") }));
    // 계정이 지워진 뒤라 이벤트는 id 만 쓴다. 이 토큰도 만든 계정이 사라져 더는 통하지 않는다
    await auditMcp(t, "account.withdraw_scheduled", "account", t.accountId, { counts: r.counts });
    return json({ ok: true });
  });
}
