import { redirect } from "next/navigation";
import { db, must } from "@/lib/db";
import { esc, facts, mailLayout, sendMail } from "@/lib/mail";
import { INTL_LOCALE, t } from "@/lib/i18n";
import { normEmail } from "@/lib/identity";
import { audit, done, settingsCtx, str } from "@/lib/settings";
import { Popover } from "@/components/console/Popover";
import Avatar from "@/components/console/Avatar";
import type { AvatarFields } from "@/lib/avatar";
import { signAvatar } from "@/lib/avatar-sign";
import { baseUrl } from "@/lib/base-url";

export const dynamic = "force-dynamic";

// 서버 액션은 함수를 클로저로 잡을 수 없어 모듈 수준에 둔다
const backTo = (ws: string, q: string) => `/console/${ws}/settings/members?${q}`;

type Member = { account_id: string; status: string; created_at: string; account: ({ email: string; name: string | null } & AvatarFields) | null };
type Group = { id: string; name: string };
type Invite = { id: string; email: string; group_ids: string[]; created_at: string; expires_at: string; accepted_at: string | null };
const BASE = baseUrl();

export default async function Members({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ ok?: string; e?: string }> }) {
  const { ws } = await params;
  const sp = await searchParams;
  const ctx = await settingsCtx(ws, "member.read", "settings/members");
  const W = ctx.workspace.id;

  const [members, groups, links, invites] = await Promise.all([
    db().from("memberships").select("account_id,status,created_at,account:accounts(email,name,avatar_url,avatar_animal,avatar_color)").eq("workspace_id", W).order("created_at"),
    db().from("permission_groups").select("id,name").eq("workspace_id", W).order("created_at"),
    db().from("membership_groups").select("account_id,group_id").eq("workspace_id", W),
    db().from("invitations").select("id,email,group_ids,created_at,expires_at,accepted_at").eq("workspace_id", W).is("accepted_at", null).order("created_at", { ascending: false }),
  ]);
  const mlist = await Promise.all((must(members) as unknown as Member[]).map(async (x) => ({ ...x, account: await signAvatar(x.account) })));
  const glist = must(groups) as Group[];
  const gname = new Map(glist.map((g) => [g.id, g.name]));
  const byAcct = new Map<string, string[]>();
  for (const l of must(links) as { account_id: string; group_id: string }[]) byAcct.set(l.account_id, [...(byAcct.get(l.account_id) ?? []), l.group_id]);
  const ilist = (must(invites) as Invite[]).filter((i) => new Date(i.expires_at) > new Date());
  const owner = ctx.workspace.owner_account_id;

  async function invite(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "member.invite", "settings/members");
    const email = normEmail(str(f, "email", 200));
    if (!email) redirect(backTo(ws, "e=email"));
    let groupIds = f.getAll("groups").map(String).filter(Boolean);
    // 권한 그룹을 줄 수 없는 사람이 초대하면 그룹 없이 초대
    if (!c.can("permission_group.assign")) groupIds = [];
    const valid = must(await db().from("permission_groups").select("id").eq("workspace_id", c.workspace.id).in("id", groupIds.length ? groupIds : ["00000000-0000-0000-0000-000000000000"])) as { id: string }[];
    const r = must(await db().from("invitations").insert({ workspace_id: c.workspace.id, email, group_ids: valid.map((g) => g.id), invited_by: c.account.id }).select("id").single()) as { id: string };
    const link = `${BASE}/login?next=${encodeURIComponent(`/console/${ws}`)}`;
    const inviter = c.account.name ?? c.account.email;
    const gnames = valid.map((g) => gname.get(g.id)).filter(Boolean).join(", ") || t(c.locale, "mail.common.none");
    const exp = new Date(Date.now() + 14 * 86400_000).toLocaleDateString(INTL_LOCALE[c.locale], { month: "long", day: "numeric", timeZone: "Asia/Seoul" });
    const logo = ((await db().from("workspaces").select("theme").eq("id", c.workspace.id).maybeSingle()).data as { theme?: { logo?: { light?: string | null } } } | null)?.theme?.logo?.light ?? null;
    await sendMail({
      to: email,
      locale: c.locale, // 초대 메일은 초대한 사람의 언어
      subject: t(c.locale, "mail.invite.subject", { inviter, workspace: c.workspace.name }),
      text: `${t(c.locale, "mail.invite.title", { workspace: c.workspace.name })}\n${t(c.locale, "mail.invite.body", { inviter })}\n\n${t(c.locale, "mail.invite.fact.workspace")}: ${c.workspace.name}\n${t(c.locale, "mail.invite.fact.groups")}: ${gnames}\n${t(c.locale, "mail.invite.fact.expires")}: ${exp}\n\n${t(c.locale, "mail.invite.button")}: ${link}\n\n${t(c.locale, "mail.invite.footNote")}`,
      html: mailLayout({
        brand: { name: c.workspace.name, logo }, preheader: t(c.locale, "mail.invite.preheader"), title: t(c.locale, "mail.invite.title", { workspace: c.workspace.name }),
        body: `<p style="margin:0 0 16px;color:#5B6172">${esc(t(c.locale, "mail.invite.body", { inviter }))}</p>${facts([[t(c.locale, "mail.invite.fact.workspace"), esc(c.workspace.name)], [t(c.locale, "mail.invite.fact.groups"), esc(gnames)], [t(c.locale, "mail.invite.fact.expires"), exp]])}`,
        hint: t(c.locale, "mail.invite.hint", { date: exp }), button: { label: t(c.locale, "mail.invite.button"), url: link },
        footNote: t(c.locale, "mail.invite.footNote"),
      }, c.locale),
    });
    await audit(c, "member.invited", "invitation", r.id, { email, group_ids: valid.map((g) => g.id) });
    done(ws, "members");
    redirect(backTo(ws, "ok=invited"));
  }

  async function cancelInvite(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "member.invite", "settings/members");
    const id = str(f, "id", 40);
    await db().from("invitations").update({ expires_at: new Date().toISOString() }).eq("id", id).eq("workspace_id", c.workspace.id);
    await audit(c, "member.invite_canceled", "invitation", id);
    done(ws, "members");
    redirect(backTo(ws, "ok=1"));
  }

  async function setStatus(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "member.remove", "settings/members");
    const id = str(f, "account", 40), status = str(f, "status", 20);
    if (id === c.workspace.owner_account_id) redirect(backTo(ws, "e=owner"));
    if (status === "remove") {
      await db().from("memberships").delete().eq("workspace_id", c.workspace.id).eq("account_id", id);
      await audit(c, "member.removed", "account", id);
    } else if (status === "suspended" || status === "active") {
      await db().from("memberships").update({ status }).eq("workspace_id", c.workspace.id).eq("account_id", id);
      await audit(c, status === "suspended" ? "member.suspended" : "member.reactivated", "account", id);
    }
    done(ws, "members");
    redirect(backTo(ws, "ok=1"));
  }

  async function assign(f: FormData) {
    "use server";
    const c = await settingsCtx(ws, "permission_group.assign", "settings/members");
    const id = str(f, "account", 40);
    const want = f.getAll("groups").map(String);
    const valid = (must(await db().from("permission_groups").select("id").eq("workspace_id", c.workspace.id)) as { id: string }[]).map((g) => g.id).filter((g) => want.includes(g));
    await db().from("membership_groups").delete().eq("workspace_id", c.workspace.id).eq("account_id", id);
    if (valid.length) must(await db().from("membership_groups").insert(valid.map((g) => ({ workspace_id: c.workspace.id, account_id: id, group_id: g }))).select("group_id"));
    await audit(c, "member.groups_assigned", "account", id, { group_ids: valid });
    done(ws, "members");
    redirect(backTo(ws, "ok=1"));
  }

  const T = (key: string, vars?: Record<string, string | number>) => t(ctx.locale, key, vars);
  return (
    <>
      <header className="q-head">
        <div>
          <h1>{T("settings.nav.members")}</h1>
        </div>
      </header>
      {sp.ok === "invited" && <p className="q-flash" role="status">{T("settings.members.invited")}</p>}
      {sp.ok === "1" && <p className="q-flash" role="status">{T("settings.members.applied")}</p>}
      {sp.e && <p className="q-flash err" role="alert">{sp.e === "owner" ? T("settings.members.errorOwner") : T("settings.members.errorEmail")}</p>}

      <section className="q-sec" style={{ borderTop: 0 }}>
        <div className="q-table-wrap" style={{ overflow: "visible" }}>
          <table className="q-table" style={{ minWidth: 720 }}>
            <thead><tr><th>{T("settings.nav.members")}</th><th>{T("settings.nav.groups")}</th><th>{T("settings.members.colStatus")}</th><th><span className="sr-only">{T("settings.notifications.colActions")}</span></th></tr></thead>
            <tbody>
              {mlist.map((m) => (
                <tr key={m.account_id}>
                  <td>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                      <Avatar who={m.account ?? {}} label={m.account?.name ?? m.account?.email ?? "?"} />
                      <span style={{ display: "flex", flexDirection: "column" }}><b>{m.account?.name ?? m.account?.email}</b><span className="q-muted">{m.account?.email}</span></span>
                    </span>
                  </td>
                  <td>
                    {m.account_id === owner ? <span className="q-chip brand">{T("settings.members.owner")}</span> : (
                      <span className="q-frow-ctl" style={{ gap: 6 }}>
                        {(byAcct.get(m.account_id) ?? []).length ? (byAcct.get(m.account_id) ?? []).map((g) => <span key={g} className="q-chip">{gname.get(g)}</span>) : <span className="none">{T("common.none")}</span>}
                        {ctx.can("permission_group.assign") && (
                          <Popover className="q-gpop" summary={<summary className="q-btn ghost xs" aria-haspopup="true">{T("settings.members.change")}</summary>}>
                            <form action={assign} role="dialog" aria-label={T("settings.members.groupsDialogAria", { name: m.account?.name ?? m.account?.email ?? "" })}>
                              <input type="hidden" name="account" value={m.account_id} />
                              <span className="cap">{T("settings.nav.groups")}</span>
                              {glist.map((g) => <label key={g.id} className="q-check"><input type="checkbox" name="groups" value={g.id} defaultChecked={(byAcct.get(m.account_id) ?? []).includes(g.id)} /> {g.name}</label>)}
                              <span className="q-actions"><button className="q-btn xs">{T("common.save")}</button></span>
                            </form>
                          </Popover>
                        )}
                      </span>
                    )}
                  </td>
                  <td>{m.status === "active" ? <span className="q-chip success dot">{T("settings.members.statusActive")}</span> : <span className="q-chip dot">{T("settings.members.statusSuspended")}</span>}</td>
                  <td>
                    {ctx.can("member.remove") && m.account_id !== owner && (
                      <div className="q-actions" style={{ justifyContent: "flex-end" }}>
                        <form action={setStatus}><input type="hidden" name="account" value={m.account_id} /><input type="hidden" name="status" value={m.status === "active" ? "suspended" : "active"} /><button className="q-btn ghost xs">{m.status === "active" ? T("settings.members.suspend") : T("settings.members.unsuspend")}</button></form>
                        <form action={setStatus}><input type="hidden" name="account" value={m.account_id} /><input type="hidden" name="status" value="remove" /><button className="q-btn danger xs">{T("settings.members.remove")}</button></form>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {ctx.can("member.invite") && (
        <form action={invite} className="q-sec">
          <h2>{T("settings.members.inviteSection")}</h2>
          <label className="q-frow"><span className="lbl">{T("settings.notifications.kind.email")}</span><input className="q-input" name="email" type="email" required placeholder="name@company.com" style={{ maxWidth: 400 }} /></label>
          {ctx.can("permission_group.assign") && glist.length > 0 && (
            <div className="q-frow"><span className="lbl">{T("settings.nav.groups")}</span>
              <div className="q-frow-ctl" role="group" aria-label={T("settings.nav.groups")}>{glist.map((g) => <label key={g.id} className="q-check"><input type="checkbox" name="groups" value={g.id} /> {g.name}</label>)}</div>
            </div>
          )}
          <div className="q-actions"><button className="q-btn"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 2 11 13" /><path d="m22 2-7 20-4-9-9-4z" /></svg>{T("settings.members.sendInvite")}</button><span className="q-muted">{T("settings.members.inviteExpiry")}</span></div>
        </form>
      )}

      {ilist.length > 0 && (
        <section className="q-sec">
          <h2>{T("settings.members.pendingInvites")}</h2>
          <div className="q-table-wrap">
            <table className="q-table">
              <tbody>
                {ilist.map((i) => (
                  <tr key={i.id}>
                    <td>{i.email}</td>
                    <td>{i.group_ids.length ? i.group_ids.map((g) => <span key={g} className="q-chip" style={{ marginRight: 4 }}>{gname.get(g) ?? T("settings.members.deletedGroup")}</span>) : <span className="none">{T("settings.members.noGroups")}</span>}</td>
                    <td className="q-muted q-num">{T("settings.members.inviteUntil", { date: new Date(i.expires_at).toLocaleDateString(INTL_LOCALE[ctx.locale]) })}</td>
                    <td style={{ textAlign: "right" }}>{ctx.can("member.invite") && <form action={cancelInvite}><input type="hidden" name="id" value={i.id} /><button className="q-btn ghost xs">{T("settings.members.cancelInvite")}</button></form>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
