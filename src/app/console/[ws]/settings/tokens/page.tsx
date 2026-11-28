import { redirect } from "next/navigation";
import { INTL_LOCALE } from "@/lib/i18n";
import { db, must } from "@/lib/db";
import { AREA_LABEL, audit, done, newApiToken, settingsCtx, sha256, str } from "@/lib/settings";
import TokenCreate, { CopyCmd } from "./TokenCreate";

export const dynamic = "force-dynamic";

type Tok = { id: string; name: string; permission_keys: string[]; last_used_at: string | null; revoked_at: string | null; created_at: string; creator: { email: string } | null };
const BASE = process.env.PUBLIC_BASE_URL ?? "https://quiry.vercel.app";

export default async function Tokens({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await settingsCtx(ws, "api_token.manage", "settings/tokens");
  const [lr, pr] = await Promise.all([
    db().from("api_tokens").select("id,name,permission_keys,last_used_at,revoked_at,created_at,creator:accounts(email)")
      .eq("workspace_id", ctx.workspace.id).order("created_at", { ascending: false }),
    db().from("permissions").select("key,area,description").order("key"),
  ]);
  const list = must(lr) as unknown as Tok[];
  const perms = must(pr) as { key: string; area: string; description: string }[];

  const cmd = `claude mcp add --transport http quiry ${BASE}/api/mcp --header "Authorization: Bearer <토큰>"`;
  const desc = new Map(perms.map((p) => [p.key, p.description]));

  async function create(name: string, keys: string[]): Promise<{ token?: string; error?: string }> {
    "use server";
    const c = await settingsCtx(ws, "api_token.manage", "settings/tokens");
    const n = name.trim().slice(0, 60);
    if (!n) return { error: "이름을 입력해 주세요" };
    // 만드는 사람이 가진 권한까지만 줄 수 있다
    const allowed = keys.filter((k) => c.can(k));
    if (!allowed.length) return { error: "권한을 하나 이상 골라 주세요" };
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
      <header className="q-head">
        <div>
          <h1>API 토큰</h1>
        </div>
      </header>
      <section className="q-sec">
        <div className="q-sech"><h2>MCP 연결</h2><CopyCmd text={cmd} /></div>
        <code className="q-code">{cmd}</code>
      </section>
      <TokenCreate create={create} perms={perms.filter((p) => ctx.can(p.key)).map((p) => ({ ...p, areaLabel: AREA_LABEL[p.area] ?? p.area }))} />
      <section className="q-sec">
        <h2>토큰 목록</h2>
        {list.length === 0 ? <p className="q-muted">아직 토큰이 없어요.</p> : (
          <div className="q-table-wrap">
            <table className="q-table" style={{ minWidth: 640 }}>
              <thead><tr><th>이름</th><th>권한</th><th>마지막 사용</th><th><span className="sr-only">동작</span></th></tr></thead>
              <tbody>
                {list.map((t) => (
                  <tr key={t.id} style={{ opacity: t.revoked_at ? 0.5 : 1 }}>
                    <td><b>{t.name}</b><br /><span className="q-muted q-num">{t.creator?.email} · {new Date(t.created_at).toLocaleDateString(INTL_LOCALE[ctx.locale])}</span></td>
                    <td><span className="q-muted">{t.permission_keys.length}개</span> <span className="q-kc">{t.permission_keys.slice(0, 2).map((k) => desc.get(k) ?? "알 수 없는 권한").join(", ")}{t.permission_keys.length > 2 ? " 외" : ""}</span></td>
                    <td className="q-muted q-num">{t.last_used_at ? new Date(t.last_used_at).toLocaleString(INTL_LOCALE[ctx.locale]) : "없음"}</td>
                    <td style={{ textAlign: "right" }}>{t.revoked_at ? <span className="q-chip dot">폐기됨</span> : <form action={revoke}><input type="hidden" name="id" value={t.id} /><button className="q-btn danger xs">폐기</button></form>}</td>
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
