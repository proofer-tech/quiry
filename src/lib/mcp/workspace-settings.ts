import "server-only";
import { z } from "zod";
import { db, must } from "../db";
import { normEmail } from "../identity";
import { createInvite } from "../member-invite";
import { storeLogo } from "../workspace-logo";
import { purgeWidgetConfig } from "../widget";
import { auditMcp, err, json, mcpCtx, notFound, requireKey, T, tokOf, type Srv, type Tok } from "./guard";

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
const allKeys = (m: Map<string, Set<string>>) => [...m.values()].flatMap((s) => [...s]);

export function registerWorkspaceSettings(server: Srv) {
  server.registerTool("update_workspace", {
    title: T("mcp.updateWorkspace.title"), description: T("mcp.updateWorkspace.description"),
    inputSchema: z.object({ name: z.string().min(1).max(80) }),
  }, async (a, ctx) => {
    const t = tokOf(ctx);
    const no = requireKey(t, "workspace.settings");
    if (no) return no;
    const c = await mcpCtx(t);
    const name = clean(a.name, 80);
    if (!name) return err(T("mcp.error.invalid"));
    must(await db().from("workspaces").update({ name }).eq("id", t.workspaceId).select("id").single());
    await purgeWidgetConfig(c.workspace.slug);
    await auditMcp(t, "workspace.settings_updated", "workspace", t.workspaceId, { name });
    return json({ ok: true, name });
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
}
