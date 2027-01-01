import "server-only";
import { loadPlanTable } from "../plan-load";
import { hasFeature } from "../plan-table";
import { z } from "zod";
import { db, must } from "../db";
import { normEmail } from "../identity";
import { createInvite } from "../member-invite";
import { storeLogo } from "../workspace-logo";
import { purgeWidgetConfig } from "../widget";
import { hideBrandDenied } from "../brand";
import { readNotice, readTerm } from "../term-settings";
import { saveTerm, termFromSites } from "../term-save";
import { termSites } from "../consent-items";
import * as S from "../site-settings";
import { sanitizeTheme } from "../settings/theme-validate";
import { signAvatar } from "../avatar-sign";
import { auditMcp, err, json, mcpCtx, notFound, requireKey, T, tokOf, type Srv, type Tok } from "./guard";
import { deleteCardsOf } from "@/lib/payapp-card";

// 워크스페이스 설정, 멤버, 권한 그룹 도구. 콘솔 settings/page, members/page, groups/page 의 액션과 같은 키와 같은 기록을 쓴다.
// 권한 상승 방지: (1) 토큰이 지금 쥔 키만 남에게 준다 (2) 자기 자신의 권한을 올리는 변경은 거부한다 (3) 삭제는 confirm_slug 가 같아야 한다.
// ponytail: 그룹의 사이트 범위(site_scope)는 키만큼 엄격히 비교하지 않고, 자기 그룹의 범위를 넓히는 경우만 막는다.

const NONE = "00000000-0000-0000-0000-000000000000";
const clean = (s: string, max: number) => s.trim().slice(0, max);

async function keysOfGroups(t: Tok, ids: string[]) {
  const m = new Map<string, Set<string>>(ids.map((i) => [i, new Set<string>()]));
  if (!ids.length) return m;
  const rows = must(await db().from("permission_group_items").select("group_id,permission_key, permission_groups!inner(workspace_id)").eq("permission_groups.workspace_id", t.workspaceId).in("group_id", ids)) as { group_id: string; permission_key: string }[];
  for (const r of rows) m.get(r.group_id)?.add(r.permission_key);
  return m;
}
// 규칙 1: 토큰이 쥐지 않은 키가 하나라도 있으면 그 키를 돌려준다
const ungrantable = (t: Tok, keys: Iterable<string>) => [...keys].find((k) => !t.keys.has(k));
const cannotGrant = (k: string) => err(T("mcp.error.cannotGrant", { permission: k }));
// 알림 필드(워크스페이스와 사이트가 같은 모양). 검증은 site-settings 의 parse* 가 한다
export const NOTIFY_SHAPE = {
  notify_contact: z.object({ channels: z.array(z.enum(["email", "sms"])), delaySec: z.number(), minIntervalSec: z.number(), activeWindowSec: z.number() }).optional(),
  notify_operator: z.object({ debounceSec: z.number() }).optional(),
  mail_from_name: z.string().nullable().optional(), mail_reply_to: z.string().nullable().optional(),
};
const allKeys = (m: Map<string, Set<string>>) => [...m.values()].flatMap((s) => [...s]);

export function registerWorkspaceSettings(server: Srv) {
  // 콘솔 설정 > 기본(settings/page.tsx save)과 같은 필드와 같은 검증. 넘긴 항목만 바뀐다
  const DEFAULTS: S.Spec = { agent_source: S.oneOf("site", "workspace"), agent_display: S.oneOf("company", "company_name", "name"), agent_avatar: S.oneOf("logo", "member"), widget_locale: S.oneOf("ko", "en", "auto"), business_hours: S.parseHours, privacy_url: S.httpUrl };
  server.registerTool("update_workspace", {
    title: T("mcp.updateWorkspace.title"), description: T("mcp.updateWorkspace.description"),
    inputSchema: z.object({
      name: z.string().min(1).max(80).optional(),
      agent_source: z.enum(["site", "workspace"]).optional(), agent_display: z.enum(["company", "company_name", "name"]).optional(), agent_avatar: z.enum(["logo", "member"]).optional(),
      widget_locale: z.enum(["ko", "en", "auto"]).optional(),
      business_hours: z.object({ tz: z.string(), days: z.array(z.number().int()), start: z.string(), end: z.string() }).optional(),
      privacy_url: z.string().nullable().optional(),
    }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "workspace.settings");
    if (no) return no;
    const c = await mcpCtx(t);
    const { name: rawName, ...rest } = Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined)) as Record<string, unknown>;
    const name = rawName === undefined ? undefined : clean(String(rawName), 80);
    if (name === "") return err(T("mcp.error.invalid"));
    if (a.business_hours) { try { new Intl.DateTimeFormat("en", { timeZone: a.business_hours.tz }); } catch { return err(T("mcp.error.invalid")); } }
    const built = S.buildPatch(rest, DEFAULTS);
    if ("bad" in built) return err(`${T("mcp.error.invalid")}: ${built.bad}`);
    const patch = { ...(name ? { name } : {}), ...built.patch };
    if (!Object.keys(patch).length) return err(T("mcp.error.invalid"));
    must(await db().from("workspaces").update(patch).eq("id", t.workspaceId).select("id").single());
    await purgeWidgetConfig(c.workspace.slug);
    await auditMcp(t, "workspace.settings_updated", "workspace", t.workspaceId, { ...(name ? { name } : {}), keys: Object.keys(built.patch) });
    return json({ ok: true, ...patch });
  });

  // 콘솔 설정 > 디자인(settings/design saveTheme)과 같은 저장. 이름, 인사말, 로고는 지금 값을 지킨다.
  // 콘솔은 전체 테마를 보내므로, 넘기지 않은 섹션과 키는 지금 값으로 채워 콘솔에서 그 값만 바꾼 것과 같게 한다.
  // ponytail: 섹션 안 키를 지우는 방법은 없다(넘긴 키만 덮는다). 필요해지면 null 을 "기본값으로"로 받는다
  server.registerTool("set_workspace_theme", {
    title: T("mcp.set_workspace_theme.title"), description: T("mcp.set_workspace_theme.description"),
    inputSchema: z.object({ theme: z.record(z.string(), z.unknown()).optional(), hide_brand: z.boolean().optional() }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "workspace.settings");
    if (no) return no;
    const c = await mcpCtx(t);
    if (a.theme === undefined && a.hide_brand === undefined) return err(T("mcp.error.invalid"));
    await loadPlanTable();
    const brandRow = must(await db().from("workspaces").select("plan,plan_override,hide_brand,workspace_app_packs(pack)").eq("id", t.workspaceId).single()) as { plan: string; plan_override: unknown; workspace_app_packs: { pack: string }[]; hide_brand: boolean };
    if (a.hide_brand !== undefined && hideBrandDenied(brandRow, a.hide_brand)) return err(T("mcp.error.hideBrandPartnerOnly"));
    if (a.hide_brand !== undefined && a.hide_brand !== brandRow.hide_brand) {
      must(await db().from("workspaces").update({ hide_brand: a.hide_brand }).eq("id", t.workspaceId).select("id").single());
      await purgeWidgetConfig(c.workspace.slug);
      await auditMcp(t, "workspace.theme_updated", "workspace", t.workspaceId, { keys: ["hide_brand"], hide_brand: a.hide_brand });
    }
    if (a.theme === undefined) return json({ ok: true, hide_brand: a.hide_brand });
    const cur = must(await db().from("workspaces").select("theme").eq("id", t.workspaceId).single()) as { theme: Record<string, unknown> | null };
    const base = cur.theme ?? {};
    const merged: Record<string, unknown> = { ...base };
    for (const [k, v] of Object.entries(a.theme)) {
      const was = base[k];
      merged[k] = v && typeof v === "object" && !Array.isArray(v) && was && typeof was === "object" ? { ...(was as object), ...(v as object) } : v;
    }
    const { theme, errors } = sanitizeTheme(merged, "en"); // 오류 문구를 읽는 쪽은 LLM 이라 다른 도구처럼 영어
    if (errors.length) return err(errors.join("\n"));
    const { name: _n, greeting: _g, logo: _l, ...design } = theme;
    const next: Record<string, unknown> = { ...(cur.theme ?? {}), color: design.color ?? {}, radius: design.radius ?? {}, font: design.font ?? {}, launcher: design.launcher };
    if (next.launcher === undefined) delete next.launcher;
    must(await db().from("workspaces").update({ theme: next }).eq("id", t.workspaceId).select("id").single());
    await purgeWidgetConfig(c.workspace.slug);
    await auditMcp(t, "workspace.theme_updated", "workspace", t.workspaceId, { keys: ["color", "radius", "font", "launcher"] });
    return json({ ok: true, theme: { color: next.color, radius: next.radius, font: next.font, launcher: next.launcher } });
  });

  // 콘솔 설정 > 알림(saveWsNotify)과 같은 필드와 같은 권한(workspace.settings)
  server.registerTool("set_workspace_notify", {
    title: T("mcp.set_workspace_notify.title"), description: T("mcp.set_workspace_notify.description"),
    inputSchema: z.object(NOTIFY_SHAPE),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "workspace.settings");
    if (no) return no;
    const c = await mcpCtx(t);
    const built = S.buildPatch(Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined)), { notify_contact: S.parseContactNotify, notify_operator: S.parseOperatorNotify, mail_from_name: S.mailFromName, mail_reply_to: S.mailReplyTo });
    if ("bad" in built) return err(`${T("mcp.error.invalid")}: ${built.bad}`);
    if (!Object.keys(built.patch).length) return err(T("mcp.error.invalid"));
    must(await db().from("workspaces").update(built.patch).eq("id", t.workspaceId).select("id").single());
    await purgeWidgetConfig(c.workspace.slug);
    await auditMcp(t, "workspace.settings_updated", "workspace", t.workspaceId, { keys: Object.keys(built.patch) });
    return json({ ok: true, ...built.patch });
  });

  // 목록 읽기: 콘솔 설정 > 멤버(member.read), 권한 그룹(permission_group.manage) 화면과 같은 값. 비밀값 없음
  server.registerTool("list_members", {
    title: T("mcp.list_members.title"), description: T("mcp.list_members.description"), inputSchema: z.object({}),
  }, async (_a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "member.read");
    if (no) return no;
    const c = await mcpCtx(t);
    const [members, groups, links] = await Promise.all([
      db().from("memberships").select("account_id,status,created_at,account:accounts(email,name,avatar_url,avatar_animal,avatar_color)").eq("workspace_id", t.workspaceId).order("created_at"),
      db().from("permission_groups").select("id,name").eq("workspace_id", t.workspaceId),
      db().from("membership_groups").select("account_id,group_id").eq("workspace_id", t.workspaceId),
    ]);
    const gname = new Map((must(groups) as { id: string; name: string }[]).map((g) => [g.id, g.name]));
    const byAcct = new Map<string, { id: string; name: string }[]>();
    for (const l of must(links) as { account_id: string; group_id: string }[]) byAcct.set(l.account_id, [...(byAcct.get(l.account_id) ?? []), { id: l.group_id, name: gname.get(l.group_id) ?? "" }]);
    type M = { account_id: string; status: string; created_at: string; account: { email: string; name: string | null; avatar_url: string | null } | null };
    return json(await Promise.all((must(members) as unknown as M[]).map(async (m) => {
      const acc = await signAvatar(m.account as never) as { email: string; name: string | null; avatar_url?: string | null } | null;
      return { account_id: m.account_id, name: acc?.name ?? null, email: acc?.email ?? null, avatar_url: acc?.avatar_url ?? null, status: m.status, owner: m.account_id === c.workspace.owner_account_id, groups: byAcct.get(m.account_id) ?? [], joined_at: m.created_at };
    })));
  });

  server.registerTool("list_invitations", {
    title: T("mcp.list_invitations.title"), description: T("mcp.list_invitations.description"), inputSchema: z.object({}),
  }, async (_a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "member.read");
    if (no) return no;
    // 콘솔과 같게 받지 않았고 만료되지 않은 초대만. 초대 토큰은 내보내지 않는다
    const rows = must(await db().from("invitations").select("id,email,group_ids,created_at,expires_at").eq("workspace_id", t.workspaceId).is("accepted_at", null).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }));
    return json(rows);
  });

  server.registerTool("list_permission_groups", {
    title: T("mcp.list_permission_groups.title"), description: T("mcp.list_permission_groups.description"), inputSchema: z.object({}),
  }, async (_a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "permission_group.manage");
    if (no) return no;
    const [groups, links, sites] = await Promise.all([
      db().from("permission_groups").select("id,name,description,site_scope").eq("workspace_id", t.workspaceId).order("created_at"),
      db().from("membership_groups").select("group_id,account_id").eq("workspace_id", t.workspaceId),
      db().from("permission_group_sites").select("group_id,widget_id").eq("workspace_id", t.workspaceId),
    ]);
    const gl = must(groups) as { id: string; name: string; description: string | null; site_scope: string }[];
    const keys = await keysOfGroups(t, gl.map((g) => g.id));
    const ml = must(links) as { group_id: string; account_id: string }[], sl = must(sites) as { group_id: string; widget_id: string }[];
    return json(gl.map((g) => ({ ...g, permission_keys: [...(keys.get(g.id) ?? [])].sort(), site_ids: sl.filter((x) => x.group_id === g.id).map((x) => x.widget_id), member_account_ids: ml.filter((x) => x.group_id === g.id).map((x) => x.account_id) })));
  });

  server.registerTool("set_workspace_logo", {
    title: T("mcp.setWorkspaceLogo.title"), description: T("mcp.setWorkspaceLogo.description"),
    inputSchema: z.object({ remove: z.boolean().default(false), content_type: z.string().max(40).optional(), data_base64: z.string().max(1_100_000).optional() }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "workspace.settings");
    if (no) return no;
    const c = await mcpCtx(t);
    let file = null;
    if (!a.remove) {
      if (!a.data_base64 || !a.content_type) return err(T("mcp.error.invalid"));
      const buf = Buffer.from(a.data_base64, "base64");
      file = { type: a.content_type, size: buf.length, bytes: async () => buf };
    }
    const r = await storeLogo(c.workspace, c.locale, file);
    if (r.error) return err(r.error);
    await auditMcp(t, "workspace.theme_updated", "workspace", t.workspaceId, { keys: ["logo"] });
    return json({ ok: true, url: r.url ?? null });
  });

  server.registerTool("delete_workspace", {
    title: T("mcp.deleteWorkspace.title"), description: T("mcp.deleteWorkspace.description"),
    inputSchema: z.object({ confirm_slug: z.string().max(200) }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "workspace.delete");
    if (no) return no;
    const c = await mcpCtx(t);
    if (a.confirm_slug !== c.workspace.slug) return err(T("mcp.error.confirmSlug"));
    must(await db().from("workspaces").update({ deleted_at: new Date().toISOString() }).eq("id", t.workspaceId).select("id").single());
    await purgeWidgetConfig(c.workspace.slug);
    await deleteCardsOf(t.workspaceId);
    await auditMcp(t, "workspace.delete_requested", "workspace", t.workspaceId, {});
    return json({ ok: true });
  });

  server.registerTool("invite_member", {
    title: T("mcp.inviteMember.title"), description: T("mcp.inviteMember.description"),
    inputSchema: z.object({ email: z.string().max(200), group_ids: z.array(z.string().uuid()).max(50).default([]) }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "member.invite");
    if (no) return no;
    const email = normEmail(a.email);
    if (!email) return err(T("mcp.error.invalid"));
    // 콘솔처럼 그룹을 줄 수 없으면 그룹 없이 초대하고, 줄 수 있어도 토큰이 쥔 키 안의 그룹만 준다(규칙 1)
    const groupIds = t.keys.has("permission_group.assign") ? a.group_ids : [];
    const bad = ungrantable(t, allKeys(await keysOfGroups(t, groupIds)));
    if (bad) return cannotGrant(bad);
    const r = await createInvite(await mcpCtx(t), email, groupIds);
    await auditMcp(t, "member.invited", "invitation", r.id, { email, group_ids: r.groupIds });
    return json({ ok: true, invitation_id: r.id, group_ids: r.groupIds });
  });

  server.registerTool("cancel_invitation", {
    title: T("mcp.cancelInvitation.title"), description: T("mcp.cancelInvitation.description"),
    inputSchema: z.object({ id: z.string().uuid() }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "member.invite");
    if (no) return no;
    const r = must(await db().from("invitations").update({ expires_at: new Date().toISOString() }).eq("id", a.id).eq("workspace_id", t.workspaceId).select("id")) as { id: string }[];
    if (!r.length) return notFound();
    await auditMcp(t, "member.invite_canceled", "invitation", a.id);
    return json({ ok: true });
  });

  server.registerTool("set_member_status", {
    title: T("mcp.setMemberStatus.title"), description: T("mcp.setMemberStatus.description"),
    inputSchema: z.object({ account_id: z.string().uuid(), status: z.enum(["active", "suspended", "remove"]) }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "member.remove");
    if (no) return no;
    const c = await mcpCtx(t);
    if (a.account_id === c.workspace.owner_account_id) return err(T("mcp.error.owner"));
    const m = must(await db().from("memberships").select("account_id").eq("workspace_id", t.workspaceId).eq("account_id", a.account_id).maybeSingle());
    if (!m) return notFound();
    if (a.status === "remove") {
      must(await db().from("memberships").delete().eq("workspace_id", t.workspaceId).eq("account_id", a.account_id).select("account_id"));
      await auditMcp(t, "member.removed", "account", a.account_id);
    } else {
      must(await db().from("memberships").update({ status: a.status }).eq("workspace_id", t.workspaceId).eq("account_id", a.account_id).select("account_id"));
      await auditMcp(t, a.status === "suspended" ? "member.suspended" : "member.reactivated", "account", a.account_id);
    }
    return json({ ok: true });
  });

  server.registerTool("assign_member_groups", {
    title: T("mcp.assignMemberGroups.title"), description: T("mcp.assignMemberGroups.description"),
    inputSchema: z.object({ account_id: z.string().uuid(), group_ids: z.array(z.string().uuid()).max(50) }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "permission_group.assign");
    if (no) return no;
    const m = must(await db().from("memberships").select("account_id").eq("workspace_id", t.workspaceId).eq("account_id", a.account_id).maybeSingle());
    if (!m) return notFound();
    const valid = (must(await db().from("permission_groups").select("id").eq("workspace_id", t.workspaceId).in("id", a.group_ids.length ? a.group_ids : [NONE])) as { id: string }[]).map((g) => g.id);
    const have = new Set((must(await db().from("membership_groups").select("group_id").eq("workspace_id", t.workspaceId).eq("account_id", a.account_id)) as { group_id: string }[]).map((r) => r.group_id));
    const added = valid.filter((g) => !have.has(g));
    // 규칙 2: 자기 자신에게는 새 그룹을 붙이지 못한다(빼는 것은 된다)
    if (a.account_id === t.accountId && added.length) return err(T("mcp.error.selfElevation"));
    // 규칙 1: 새로 붙는 그룹의 키는 모두 토큰이 쥐고 있어야 한다
    const bad = ungrantable(t, allKeys(await keysOfGroups(t, added)));
    if (bad) return cannotGrant(bad);
    must(await db().from("membership_groups").delete().eq("workspace_id", t.workspaceId).eq("account_id", a.account_id).select("group_id"));
    if (valid.length) must(await db().from("membership_groups").insert(valid.map((g) => ({ workspace_id: t.workspaceId, account_id: a.account_id, group_id: g }))).select("group_id"));
    await auditMcp(t, "member.groups_assigned", "account", a.account_id, { group_ids: valid });
    return json({ ok: true, group_ids: valid });
  });

  server.registerTool("save_permission_group", {
    title: T("mcp.savePermissionGroup.title"), description: T("mcp.savePermissionGroup.description"),
    inputSchema: z.object({
      id: z.string().uuid().optional(), name: z.string().min(1).max(60), description: z.string().max(200).optional(),
      permission_keys: z.array(z.string().max(100)).max(200), site_scope: z.enum(["all", "selected"]).default("all"), site_ids: z.array(z.string().uuid()).max(200).default([]),
    }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "permission_group.manage");
    if (no) return no;
    const name = clean(a.name, 60), description = clean(a.description ?? "", 200) || null;
    if (!name) return err(T("mcp.error.invalid"));
    const all = new Set((must(await db().from("permissions").select("key")) as { key: string }[]).map((p) => p.key));
    const keys = [...new Set(a.permission_keys)].filter((k) => all.has(k));
    const wsSites = new Set((must(await db().from("widgets").select("id").eq("workspace_id", t.workspaceId)) as { id: string }[]).map((w) => w.id));
    const picked = a.site_scope === "selected" ? [...new Set(a.site_ids)].filter((x) => wsSites.has(x)) : [];
    if (a.site_scope === "selected" && !picked.length) return err(T("mcp.error.sitesRequired"));
    let gid = a.id ?? "";
    let before = new Set<string>(), beforeSites = new Set<string>(), beforeScope = "all";
    if (gid) {
      const g = must(await db().from("permission_groups").select("id,site_scope").eq("id", gid).eq("workspace_id", t.workspaceId).maybeSingle()) as { id: string; site_scope: string } | null;
      if (!g) return notFound();
      beforeScope = g.site_scope;
      before = (await keysOfGroups(t, [gid])).get(gid)!;
      beforeSites = new Set((must(await db().from("permission_group_sites").select("widget_id").eq("group_id", gid)) as { widget_id: string }[]).map((r) => r.widget_id));
    }
    // 규칙 1: 이 저장으로 새로 생기는 키는 모두 토큰이 쥐고 있어야 한다(원래 있던 키를 남겨 두는 것은 된다)
    const added = keys.filter((k) => !before.has(k));
    const bad = ungrantable(t, added);
    if (bad) return cannotGrant(bad);
    // 규칙 2: 내가 속한 그룹이면 키나 사이트 범위를 넓히는 저장은 거부한다
    if (gid) {
      const mine = must(await db().from("membership_groups").select("group_id").eq("workspace_id", t.workspaceId).eq("account_id", t.accountId).eq("group_id", gid).maybeSingle());
      const widened = beforeScope === "selected" && (a.site_scope === "all" || picked.some((s) => !beforeSites.has(s)));
      if (mine && (added.length || widened)) return err(T("mcp.error.selfElevation"));
    }
    if (gid) {
      const r = await db().from("permission_groups").update({ name, description, site_scope: a.site_scope }).eq("id", gid).eq("workspace_id", t.workspaceId).select("id").single();
      if (r.error) return err(T("mcp.error.duplicateName"));
    } else {
      const r = await db().from("permission_groups").insert({ workspace_id: t.workspaceId, name, description, site_scope: a.site_scope }).select("id").single();
      if (r.error) return err(T("mcp.error.duplicateName"));
      gid = (r.data as { id: string }).id;
    }
    must(await db().from("permission_group_items").delete().eq("group_id", gid).select("group_id"));
    if (keys.length) must(await db().from("permission_group_items").insert(keys.map((k) => ({ group_id: gid, permission_key: k }))).select("group_id"));
    must(await db().from("permission_group_sites").delete().eq("group_id", gid).select("group_id"));
    if (picked.length) must(await db().from("permission_group_sites").insert(picked.map((w) => ({ group_id: gid, widget_id: w, workspace_id: t.workspaceId }))).select("group_id"));
    await auditMcp(t, a.id ? "permission_group.updated" : "permission_group.created", "permission_group", gid, { name, permission_keys: keys, site_scope: a.site_scope, site_ids: picked });
    return json({ ok: true, id: gid });
  });

  server.registerTool("delete_permission_group", {
    title: T("mcp.deletePermissionGroup.title"), description: T("mcp.deletePermissionGroup.description"),
    inputSchema: z.object({ id: z.string().uuid() }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "permission_group.manage");
    if (no) return no;
    const r = must(await db().from("permission_groups").delete().eq("id", a.id).eq("workspace_id", t.workspaceId).select("id,name")) as { name: string }[];
    if (!r.length) return notFound();
    await auditMcp(t, "permission_group.deleted", "permission_group", a.id, { name: r[0].name });
    return json({ ok: true });
  });

  // 콘솔 settings/app/term/notice(TermNotice)와 같은 값과 같은 저장 명령(saveTerm). 요금제는 mcpCtx 가 읽은 plan 으로 판정한다
  server.registerTool("get_term_notice", {
    title: T("mcp.getTermNotice.title"), description: T("mcp.getTermNotice.description"), inputSchema: z.object({}),
  }, async (_a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "workspace.settings");
    if (no) return no;
    await loadPlanTable();
    const c = await mcpCtx(t), w = c.workspace;
    const term = readTerm(w.settings, w), when = readNotice(w.settings);
    const sites = (await termFromSites(c, w.settings)).map((s) => ({ site: s.key, name: s.name, from: s.term ? "term" : "site_domain", address: s.address, site_domain_address: s.ownAddress }));
    return json({ plan: w.plan ?? null, partner: hasFeature(w, "consent_notice_mail"), show_quiry: term.showQuiry, auto_notice: term.autoNotice, reconfirm: term.reconfirm, result_when: when.result, reconfirm_lead_days: when.reconfirm, sites });
  });
  server.registerTool("update_term_notice", {
    title: T("mcp.updateTermNotice.title"), description: T("mcp.updateTermNotice.description"),
    inputSchema: z.object({ show_quiry: z.boolean().optional(), auto_notice: z.boolean().optional(), reconfirm: z.boolean().optional(), with_send: z.boolean().optional(), site: z.string().max(80).optional().describe("site key. Pass with from"), from: z.enum(["site_domain", "term"]).optional().describe("sender address of this site's terms mail") }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "workspace.settings");
    if (no) return no;
    if ((a.site === undefined) !== (a.from === undefined) || (a.show_quiry === undefined && a.auto_notice === undefined && a.reconfirm === undefined && a.from === undefined)) return err(T("mcp.error.invalid"));
    let from: { widgetId: string; term: boolean } | undefined;
    if (a.from !== undefined) {
      const s = (await termSites(t.workspaceId)).find((x) => x.key === a.site);
      if (!s) return err("site_not_found");
      from = { widgetId: s.id, term: a.from === "term" };
    }
    const r = await saveTerm(t.workspaceId, t.accountId, { showQuiry: a.show_quiry, autoNotice: a.auto_notice, reconfirm: a.reconfirm, from }, a.with_send === true, await mcpCtx(t));
    if (!r.ok) return err(r.code === "site_not_found" ? "site_not_found" : r.code === "needs_send" ? T("mcp.error.termNeedsSend") : T("mcp.error.termPartnerOnly"));
    await auditMcp(t, "workspace.settings_updated", "workspace", t.workspaceId, { keys: ["term"] });
    return json({ ok: true });
  });
}
