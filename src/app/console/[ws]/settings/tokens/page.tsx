import { redirect } from "next/navigation";
import { db, must } from "@/lib/db";
import { AREA_LABEL, audit, done, newApiToken, settingsCtx, sha256, str } from "@/lib/settings";
import TokenCreate from "./TokenCreate";

export const dynamic = "force-dynamic";

type Tok = { id: string; name: string; permission_keys: string[]; last_used_at: string | null; revoked_at: string | null; created_at: string; creator: { email: string } | null };
const BASE = process.env.PUBLIC_BASE_URL ?? "https://quiry.vercel.app";

export default async function Tokens({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await settingsCtx(ws, "api_token.manage", "settings/tokens");
  const list = must(await db().from("api_tokens").select("id,name,permission_keys,last_used_at,revoked_at,created_at,creator:accounts(email)")
    .eq("workspace_id", ctx.workspace.id).order("created_at", { ascending: false })) as unknown as Tok[];
  const perms = must(await db().from("permissions").select("key,area,description").order("key")) as { key: string; area: string; description: string }[];

  async function create(name: string, keys: string[]): Promise<{ token?: string; error?: string }> {
    "use server";
    const c = await settingsCtx(ws, "api_token.manage", "settings/tokens");
    const n = name.trim().slice(0, 60);
    if (!n) return { error: "이름을 입력해 주세요" };
    // 만드는 사람이 가진 권한까지만 줄 수 있다
    const allowed = keys.filter((k) => c.can(k));
    if (!allowed.length) return { error: "권한을 하나 이상 고르세요" };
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

  return (
    <>
      <h1>API 토큰</h1>
      <p className="qs-desc">MCP 와 API 에 쓰는 토큰입니다. 토큰마다 쓸 수 있는 권한을 고릅니다. 토큰으로 한 답장은 토큰을 만든 사람 이름으로 나갑니다.</p>
      <div className="qs-card">
        <h3>MCP 연결</h3>
        <code className="qs-code">{`claude mcp add --transport http quiry ${BASE}/api/mcp --header "Authorization: Bearer <토큰>"`}</code>
        <p className="qs-desc" style={{ margin: 0 }}>도구: list_conversations, get_conversation, reply, add_note, set_status, assign, search_contacts, get_contact, list_events</p>
      </div>
      <TokenCreate create={create} perms={perms.filter((p) => ctx.can(p.key)).map((p) => ({ ...p, areaLabel: AREA_LABEL[p.area] ?? p.area }))} />
      <div className="qs-card">
        <h3>토큰 목록</h3>
        <table className="qs-table">
          <thead><tr><th>이름</th><th>권한</th><th>마지막 사용</th><th></th></tr></thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={4} className="qs-label">아직 없습니다</td></tr>}
            {list.map((t) => (
              <tr key={t.id} style={{ opacity: t.revoked_at ? 0.5 : 1 }}>
                <td><b>{t.name}</b><br /><span className="qs-label">{t.creator?.email} · {new Date(t.created_at).toLocaleDateString("ko-KR")}</span></td>
                <td>{t.permission_keys.map((k) => <span key={k} className="qs-badge muted">{k}</span>)}</td>
                <td className="qs-label">{t.last_used_at ? new Date(t.last_used_at).toLocaleString("ko-KR") : "-"}</td>
                <td>{t.revoked_at ? <span className="qs-label">폐기됨</span> : <form action={revoke}><input type="hidden" name="id" value={t.id} /><button className="qs-btn danger">폐기</button></form>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
