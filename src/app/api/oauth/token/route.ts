import { db, must } from "@/lib/db";
import { ACCESS_TTL, authClient, mint, pkce, sha } from "@/lib/oauth";

export const dynamic = "force-dynamic";

// RFC 6749 토큰 엔드포인트. 공개 클라이언트(PKCE S256)만 받는다.
// authorization_code: 코드는 한 번만 쓰이고 10분 안에, 등록된 redirect_uri 와 PKCE verifier 가 맞아야 한다.
// refresh_token: 회전한다(새 쌍을 내고 이전 리프레시는 바로 무효).
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization", "Cache-Control": "no-store" };
const err = (error: string, status = 400) => Response.json({ error }, { status, headers: CORS });
const out = (m: ReturnType<typeof mint>) => Response.json({ access_token: m.access, token_type: "Bearer", expires_in: ACCESS_TTL, refresh_token: m.refresh }, { headers: CORS });

const tokenAlive = async (id: string) => !!must(await db().from("api_tokens").select("id").eq("id", id).is("revoked_at", null).maybeSingle());

export async function POST(req: Request) {
  const f = new URLSearchParams(await req.text());
  const grant = f.get("grant_type");
  const now = new Date().toISOString();
  // client_id 는 동적 등록 uuid 이거나 CIMD URL 이다. 해석되지 않으면 invalid_client. 이후엔 내부 uuid 로 비교한다.
  const cl = await authClient(req, f); // 시크릿이 있는 사전 등록 클라이언트는 client_secret_basic 또는 post 로 인증
  if (!cl) return err("invalid_client", 401);

  if (grant === "authorization_code") {
    const code = f.get("code") ?? "", verifier = f.get("code_verifier") ?? "";
    if (!code || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return err("invalid_request");
    // 먼저 사용 처리해서 같은 코드의 동시 교환을 막는다
    const c = must(await db().from("oauth_codes").update({ used_at: now }).eq("code_hash", sha(code)).is("used_at", null).gt("expires_at", now)
      .select("client_id,redirect_uri,code_challenge,workspace_id,account_id,api_token_id")) as
      { client_id: string; redirect_uri: string; code_challenge: string; workspace_id: string; account_id: string; api_token_id: string | null }[];
    const r = c[0];
    if (!r || r.client_id !== cl.client_id || r.redirect_uri !== f.get("redirect_uri") || pkce(verifier) !== r.code_challenge || !r.api_token_id || !(await tokenAlive(r.api_token_id))) return err("invalid_grant");
    const m = mint();
    must(await db().from("oauth_tokens").insert({ client_id: r.client_id, workspace_id: r.workspace_id, account_id: r.account_id, api_token_id: r.api_token_id, ...m.cols }).select("id"));
    return out(m);
  }

  if (grant === "refresh_token") {
    const rt = f.get("refresh_token") ?? "";
    if (!rt) return err("invalid_request");
    const old = must(await db().from("oauth_tokens").select("api_token_id").eq("refresh_hash", sha(rt)).eq("client_id", cl.client_id).is("revoked_at", null).gt("refresh_expires_at", now).maybeSingle()) as { api_token_id: string | null } | null;
    if (!old?.api_token_id || !(await tokenAlive(old.api_token_id))) return err("invalid_grant"); // 가리키는 토큰이 폐기됐으면 갱신하지 않는다
    const m = mint();
    const u = must(await db().from("oauth_tokens").update(m.cols).eq("refresh_hash", sha(rt)).eq("client_id", cl.client_id).is("revoked_at", null).gt("refresh_expires_at", now).select("id")) as { id: string }[];
    if (!u.length) return err("invalid_grant");
    return out(m);
  }
  return err("unsupported_grant_type");
}
export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
