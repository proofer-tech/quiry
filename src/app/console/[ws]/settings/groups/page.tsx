import Link from "next/link";
import { consoleTitle } from "@/lib/console-title";
import { redirect } from "next/navigation";
import { db, must } from "@/lib/db";
import { audit, done, settingsCtx, str } from "@/lib/settings";
import Icon from "@/components/console/Icon";
import { permHint, permLabel } from "@/lib/permission-hints";
import { t, tn } from "@/lib/i18n";
import { servicesOn, permHidden } from "@/lib/services-on";
import GroupPerms, { type Section } from "./GroupPerms";

export const dynamic = "force-dynamic";

// 서버 액션은 함수를 클로저로 잡을 수 없어 모듈 수준에 둔다
const backTo = (ws: string, q: string) => `/console/${ws}/settings/groups?${q}`;

type Perm = { key: string; area: string; description: string; scope: "site" | "workspace" | null };
type Group = { id: string; name: string; description: string | null; site_scope: "all" | "selected" };
type Site = { id: string; name: string; display_name: string | null; favicon: string | null; favicon_url: string | null };
// 사이트 권한 묶음의 area. permissions.scope 가 없는 옛 행의 대비이고, 있으면 scope 를 따른다
const SITE_AREAS = ["conversation", "contact", "lead", "form", "site", "notification"];

export const generateMetadata = consoleTitle("settings.nav.groups", true);

export default async function Groups({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ g?: string; ok?: string; e?: string }> }) {
  const { ws } = await params;
  const sp = await searchParams;
  const ctx = await settingsCtx(ws, "permission_group.manage", "settings/groups");
  const W = ctx.workspace.id;

  const [perms, groups, items, links, siteRows, scopeRows] = await Promise.all([
    db().from("permissions").select("key,area,description,scope").order("key"),
    db().from("permission_groups").select("id,name,description,site_scope").eq("workspace_id", W).order("created_at"),
    db().from("permission_group_items").select("group_id,permission_key, permission_groups!inner(workspace_id)").eq("permission_groups.workspace_id", W),
    db().from("membership_groups").select("group_id,account_id").eq("workspace_id", W),
    db().from("widgets").select("id,name,display_name,favicon,favicon_url").eq("workspace_id", W).order("created_at"),
    db().from("permission_group_sites").select("group_id,widget_id").eq("workspace_id", W),
  ]);
  const sites = must(siteRows) as Site[];
  const siteIds = new Set(sites.map((x) => x.id));
  const sitesOf = new Map<string, string[]>();
  for (const r of must(scopeRows) as { group_id: string; widget_id: string }[]) sitesOf.set(r.group_id, [...(sitesOf.get(r.group_id) ?? []), r.widget_id]);
  const svcOn = servicesOn(ctx.workspace.settings);
  const plist = (must(perms) as Perm[]).filter((p) => !permHidden(p.key, svcOn));
  const glist = must(groups) as Group[];
  const keysOf = new Map<string, Set<string>>();
  for (const i of must(items) as { group_id: string; permission_key: string }[]) {
    if (!keysOf.has(i.group_id)) keysOf.set(i.group_id, new Set());
    keysOf.get(i.group_id)!.add(i.permission_key);
  }
  const linkRows = must(links) as { group_id: string; account_id: string }[];
  const accIds = [...new Set(linkRows.map((l) => l.account_id))];
  const accs = accIds.length ? must(await db().from("accounts").select("id,email,name").in("id", accIds)) as { id: string; email: string; name: string | null }[] : [];
  const accOf = new Map(accs.map((a) => [a.id, a]));
  const memberCount = new Map<string, number>();
  const memberNames = new Map<string, string[]>();
  for (const l of linkRows) {
    const account = accOf.get(l.account_id);
    memberCount.set(l.group_id, (memberCount.get(l.group_id) ?? 0) + 1);
    memberNames.set(l.group_id, [...(memberNames.get(l.group_id) ?? []), account?.name || account?.email || t(ctx.locale, "settings.groups.noName")]);
  }
  const cur = sp.g === "new" ? null : glist.find((g) => g.id === sp.g) ?? glist[0] ?? null;

  async function save(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "permission_group.manage", "settings/groups");
    const id = str(f, "id", 40);
    const name = str(f, "name", 60), description = str(f, "description", 200) || null;
    if (!name) redirect(backTo(ws, `g=${id || "new"}&e=name`));
    const all = (must(await db().from("permissions").select("key")) as { key: string }[]).map((p) => p.key);
    let keys = f.getAll("perm").map(String).filter((k) => all.includes(k));
    // 폼을 끄면 화면에서 숨긴 설문 권한은 저장된 값을 그대로 지킨다
    const svc = servicesOn(c.workspace.settings);
    if (id) {
      const old = (must(await db().from("permission_group_items").select("permission_key, permission_groups!inner(workspace_id)").eq("group_id", id).eq("permission_groups.workspace_id", c.workspace.id)) as { permission_key: string }[]).map((r) => r.permission_key);
      keys = [...new Set([...keys.filter((k) => !permHidden(k, svc)), ...old.filter((k) => permHidden(k, svc))])];
    } else keys = keys.filter((k) => !permHidden(k, svc));
    // 사이트 범위: 고른 사이트는 이 워크스페이스 사이트만 받고, 고른 사이트만인데 0개면 저장하지 않는다
    const wsSites = (must(await db().from("widgets").select("id").eq("workspace_id", c.workspace.id)) as { id: string }[]).map((w) => w.id);
    const site_scope = f.get("scope") === "selected" ? "selected" : "all";
    const picked = site_scope === "selected" ? [...new Set(f.getAll("site").map(String))].filter((x) => wsSites.includes(x)) : [];
    if (site_scope === "selected" && !picked.length) redirect(backTo(ws, `g=${id || "new"}&e=sites`));
    let gid = id;
    if (gid) {
      const r = await db().from("permission_groups").update({ name, description, site_scope }).eq("id", gid).eq("workspace_id", c.workspace.id).select("id").single();
      if (r.error) redirect(backTo(ws, `g=${gid}&e=dup`));
    } else {
      const r = await db().from("permission_groups").insert({ workspace_id: c.workspace.id, name, description, site_scope }).select("id").single();
      if (r.error) redirect(backTo(ws, "g=new&e=dup"));
      gid = r.data!.id;
    }
    await db().from("permission_group_items").delete().eq("group_id", gid);
    if (keys.length) must(await db().from("permission_group_items").insert(keys.map((k) => ({ group_id: gid, permission_key: k }))).select("group_id"));
    await db().from("permission_group_sites").delete().eq("group_id", gid);
    if (picked.length) must(await db().from("permission_group_sites").insert(picked.map((w) => ({ group_id: gid, widget_id: w, workspace_id: c.workspace.id }))).select("group_id"));
    await audit(c, id ? "permission_group.updated" : "permission_group.created", "permission_group", gid, { name, permission_keys: keys, site_scope, site_ids: picked });
    done(ws, "groups");
    redirect(backTo(ws, `g=${gid}&ok=1`));
  }

  async function remove(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "permission_group.manage", "settings/groups");
    const id = str(f, "id", 40);
    const r = must(await db().from("permission_groups").delete().eq("id", id).eq("workspace_id", c.workspace.id).select("id,name")) as { name: string }[];
    if (r.length) await audit(c, "permission_group.deleted", "permission_group", id, { name: r[0].name });
    done(ws, "groups");
    redirect(backTo(ws, "ok=deleted"));
  }

  const selected = cur ? keysOf.get(cur.id) ?? new Set<string>() : new Set<string>();
  const T = (key: string, vars?: Record<string, string | number>) => t(ctx.locale, key, vars);
  // 보드: 사이트 권한(문의, 고객, 사이트 설정, 알림)과 워크스페이스 권한(멤버와 권한, 워크스페이스)
  const isSite = (p: Perm) => (p.scope ? p.scope === "site" : SITE_AREAS.includes(p.area));
  const mk = (label: string, ps: Perm[]): Section => ({ label, perms: ps.map((p) => ({ key: p.key, label: permLabel(ctx.locale, p.key, p.description), hint: permHint(ctx.locale, p.key) })) });
  const bySite = (areas: string[]) => plist.filter((p) => isSite(p) && areas.includes(p.area));
  const siteDefs: [string, Perm[]][] = [
    [T("settings.groups.sectionConversation"), bySite(["conversation"])], [T("settings.notifications.audience.contact"), bySite(["lead", "contact"])],
    [T("settings.groups.sectionForm"), bySite(["form"])], [T("settings.groups.sectionSite"), bySite(["site"])], [T("settings.nav.notifications"), bySite(["notification"])],
  ];
  const knownSite = new Set(["conversation", "contact", "lead", "form", "site", "notification"]);
  for (const a of new Set(plist.filter((p) => isSite(p) && !knownSite.has(p.area)).map((p) => p.area))) siteDefs.push([a, bySite([a])]);
  const wsAll = plist.filter((p) => !isSite(p));
  const isMember = (p: Perm) => p.key.startsWith("member.") || p.key.startsWith("permission_group.");
  const siteSections = siteDefs.filter(([, ps]) => ps.length).map(([l, ps]) => mk(l, ps));
  const isSend = (p: Perm) => p.key.startsWith("send.");
  const wsSections = ([[T("settings.groups.sectionMembers"), wsAll.filter(isMember)], [T("settings.groups.sectionSend"), wsAll.filter(isSend)], [T("settings.general.workspace"), wsAll.filter((p) => !isMember(p) && !isSend(p))]] as [string, Perm[]][]).filter(([, ps]) => ps.length).map(([l, ps]) => mk(l, ps));
  const curScope = cur?.site_scope ?? "all";
  const curSites = cur ? (sitesOf.get(cur.id) ?? []).filter((x) => siteIds.has(x)) : [];
  const countOf = (g: Group) => (g.site_scope === "selected" ? tn(ctx.locale, "settings.groups.siteCount", (sitesOf.get(g.id) ?? []).filter((x) => siteIds.has(x)).length) : T("settings.groups.allSites"));
  const names = cur ? memberNames.get(cur.id) ?? [] : [];
  return (
    <>
      <header className="q-head">
        <div>
          <h1>{T("settings.nav.groups")}</h1>
        </div>
        <Link href={backTo(ws, "g=new")} className="q-btn outline" aria-current={sp.g === "new" ? "page" : undefined}><Icon name="plus" />{T("settings.groups.new")}</Link>
      </header>
      {sp.ok === "1" && <p className="q-flash" role="status">{T("common.saved")}</p>}
      {sp.ok === "deleted" && <p className="q-flash" role="status">{T("settings.groups.deleted")}</p>}
      {sp.e && <p className="q-flash err" role="alert">{sp.e === "dup" ? T("settings.groups.errorDuplicate") : sp.e === "sites" ? T("settings.groups.errorSites") : T("settings.groups.errorName")}</p>}

      <div className="q-split" style={{ paddingTop: sp.ok || sp.e ? 16 : 0 }}>
        <nav className="q-glist" aria-label={T("settings.groups.listLabel")}>
          {glist.map((g) => (
            <Link key={g.id} href={backTo(ws, `g=${g.id}`)} className="q-gitem" aria-current={cur?.id === g.id ? "true" : undefined}>
              <b>{g.name}</b><small>{countOf(g)} · {tn(ctx.locale, "settings.groups.permCount", keysOf.get(g.id)?.size ?? 0)} · {tn(ctx.locale, "settings.groups.memberCount", memberCount.get(g.id) ?? 0)}</small>
            </Link>
          ))}
          {sp.g === "new" && <span className="q-gitem" aria-current="true"><b>{T("settings.groups.new")}</b></span>}
        </nav>

        <form action={save} key={cur?.id ?? "new"} style={{ flex: "1 1 520px", minWidth: 0, display: "flex", flexDirection: "column", gap: 20 }}>
          <input type="hidden" name="id" value={cur?.id ?? ""} />
          <div className="q-checks">
            <label className="q-field"><span className="lbl">{T("settings.groups.groupName")}</span><input className="q-input" name="name" defaultValue={cur?.name ?? ""} required maxLength={60} /></label>
            <label className="q-field"><span className="lbl">{T("settings.groups.description")}</span><input className="q-input" name="description" defaultValue={cur?.description ?? ""} maxLength={200} /></label>
          </div>
          {cur && (
            <div className="q-note" style={{ display: "flex", alignItems: "center", gap: 10, paddingTop: 6, paddingBottom: 6, fontSize: 14 }}>
              <span style={{ color: "var(--q-ink-sub)" }}>{T("settings.nav.members")}</span>
              <span style={{ fontWeight: 400 }}>{names.length ? names.join(", ") : T("common.none")}</span>
              <Link href={`/console/${ws}/settings/members`} className="q-btn ghost" style={{ marginLeft: "auto" }}>{T("settings.groups.addMembers")}</Link>
            </div>
          )}
          <GroupPerms
            siteSections={siteSections} wsSections={wsSections}
            sites={sites.map((x) => ({ id: x.id, name: x.display_name || x.name, icon: x.favicon_url ?? x.favicon }))}
            initialKeys={[...selected].filter((k) => !permHidden(k, svcOn))} initialScope={curScope} initialSites={curSites} isNew={!cur} remove={remove}
            tx={{ sitePerms: T("settings.groups.sitePerms"), workspacePerms: T("settings.groups.workspacePerms"), applySites: T("settings.groups.applySites"), scopeAll: T("settings.groups.scopeAll"), scopeSome: T("settings.groups.scopeSome"),
              selectAll: T("settings.groups.selectAll"), selectAllOf: T("settings.groups.selectAllOf", { name: "{name}" }), remove: T("settings.groups.deleteGroup"), save: cur ? T("common.save") : T("settings.groups.create"),
              total: plist.length, selectedCount: T("settings.groups.selectedCount", { total: plist.length, count: "{count}" }), deleteHint: T("settings.groups.deleteHint") }}
          />
        </form>
      </div>
    </>
  );
}
