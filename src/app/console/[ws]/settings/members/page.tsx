import { redirect } from "next/navigation";
import { db, must } from "@/lib/db";
import { esc, mailShell, sendMail } from "@/lib/mail";
import { normEmail } from "@/lib/identity";
import { audit, done, settingsCtx, str } from "@/lib/settings";

export const dynamic = "force-dynamic";

// 서버 액션은 함수를 클로저로 잡을 수 없어 모듈 수준에 둔다
const backTo = (ws: string, q: string) => `/console/${ws}/settings/members?${q}`;

type Member = { account_id: string; status: string; created_at: string; account: { email: string; name: string | null } | null };
type Group = { id: string; name: string };
type Invite = { id: string; email: string; group_ids: string[]; created_at: string; expires_at: string; accepted_at: string | null };
const BASE = process.env.PUBLIC_BASE_URL ?? "https://quiry.vercel.app";

export default async function Members({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ ok?: string; e?: string }> }) {
  const { ws } = await params;
  const sp = await searchParams;
  const ctx = await settingsCtx(ws, "member.read", "settings/members");
  const W = ctx.workspace.id;

  const [members, groups, links, invites] = await Promise.all([
    db().from("memberships").select("account_id,status,created_at,account:accounts(email,name)").eq("workspace_id", W).order("created_at"),
    db().from("permission_groups").select("id,name").eq("workspace_id", W).order("name"),
    db().from("membership_groups").select("account_id,group_id").eq("workspace_id", W),
    db().from("invitations").select("id,email,group_ids,created_at,expires_at,accepted_at").eq("workspace_id", W).is("accepted_at", null).order("created_at", { ascending: false }),
  ]);
  const mlist = must(members) as unknown as Member[];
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
    await sendMail({
      to: email,
      subject: `[quiry] ${c.workspace.name} 워크스페이스 초대`,
      text: `${c.account.name ?? c.account.email} 님이 ${c.workspace.name} 문의 콘솔에 초대했습니다.\n이 이메일 주소로 로그인하면 바로 들어갈 수 있습니다.\n${link}\n초대는 14일 동안 유효합니다.`,
      html: mailShell(`<p>${esc(c.account.name ?? c.account.email)} 님이 <b>${esc(c.workspace.name)}</b> 문의 콘솔에 초대했습니다.</p><p>이 이메일 주소로 로그인하면 바로 들어갈 수 있습니다.</p><p><a href="${link}" style="display:inline-block;padding:10px 16px;background:#344FE0;color:#fff;border-radius:6px;text-decoration:none">로그인하고 참여하기</a></p><p style="color:#5B6172;font-size:13px">초대는 14일 동안 유효합니다.</p>`, c.workspace.name),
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

  return (
    <>
      <h1>구성원</h1>
      <p className="qs-desc">역할은 없습니다. 무엇을 할 수 있는지는 각 구성원에게 준 권한 그룹들의 권한을 합친 것입니다.</p>
      {sp.ok === "invited" && <p className="qs-msg">초대 메일을 보냈습니다.</p>}
      {sp.ok === "1" && <p className="qs-msg">반영했습니다.</p>}
      {sp.e && <p className="qs-err">{sp.e === "owner" ? "워크스페이스 소유자는 정지하거나 내보낼 수 없습니다." : "이메일 주소를 확인해 주세요."}</p>}

      <div className="qs-card">
        <table className="qs-table">
          <thead><tr><th>구성원</th><th>권한 그룹</th><th>상태</th><th></th></tr></thead>
          <tbody>
            {mlist.map((m) => (
              <tr key={m.account_id}>
                <td><b>{m.account?.name ?? m.account?.email}</b><br /><span className="qs-label">{m.account?.email}</span></td>
                <td>
                  {m.account_id === owner && <span className="qs-badge">소유자(전체 권한)</span>}
                  {ctx.can("permission_group.assign") && m.account_id !== owner ? (
                    <form action={assign}>
                      <input type="hidden" name="account" value={m.account_id} />
                      <div className="qs-row">
                        {glist.map((g) => <label key={g.id} className="qs-check"><input type="checkbox" name="groups" value={g.id} defaultChecked={(byAcct.get(m.account_id) ?? []).includes(g.id)} /> {g.name}</label>)}
                        <button className="qs-btn ghost">그룹 저장</button>
                      </div>
                    </form>
                  ) : (byAcct.get(m.account_id) ?? []).map((g) => <span key={g} className="qs-badge muted">{gname.get(g)}</span>)}
                </td>
                <td>{m.status === "active" ? "활성" : "정지"}</td>
                <td>
                  {ctx.can("member.remove") && m.account_id !== owner && (
                    <div className="qs-row">
                      <form action={setStatus}><input type="hidden" name="account" value={m.account_id} /><input type="hidden" name="status" value={m.status === "active" ? "suspended" : "active"} /><button className="qs-btn ghost">{m.status === "active" ? "정지" : "다시 활성"}</button></form>
                      <form action={setStatus}><input type="hidden" name="account" value={m.account_id} /><input type="hidden" name="status" value="remove" /><button className="qs-btn danger">내보내기</button></form>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {ctx.can("member.invite") && (
        <form action={invite} className="qs-card">
          <h3>초대</h3>
          <div className="qs-field"><label>이메일</label><input className="qs-input" name="email" type="email" required placeholder="name@company.com" /></div>
          {ctx.can("permission_group.assign") && (
            <div className="qs-field"><span className="qs-label">줄 권한 그룹</span>
              <div className="qs-row">{glist.map((g) => <label key={g.id} className="qs-check"><input type="checkbox" name="groups" value={g.id} /> {g.name}</label>)}</div>
            </div>
          )}
          <button className="qs-btn">초대 메일 보내기</button>
        </form>
      )}

      {ilist.length > 0 && (
        <div className="qs-card">
          <h3>대기 중인 초대</h3>
          <table className="qs-table">
            <tbody>
              {ilist.map((i) => (
                <tr key={i.id}>
                  <td>{i.email}</td>
                  <td>{i.group_ids.map((g) => <span key={g} className="qs-badge muted">{gname.get(g) ?? "삭제된 그룹"}</span>)}</td>
                  <td className="qs-label">{new Date(i.expires_at).toLocaleDateString("ko-KR")} 까지</td>
                  <td>{ctx.can("member.invite") && <form action={cancelInvite}><input type="hidden" name="id" value={i.id} /><button className="qs-btn ghost">취소</button></form>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
