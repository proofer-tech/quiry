import { db, must } from "@/lib/db";

export const dynamic = "force-dynamic";

// RFC 7591 동적 클라이언트 등록. 공개 클라이언트(PKCE, 비밀 없음)만 받는다.
// 허용 redirect_uri: Claude 콜백과 localhost(MCP 클라이언트 도구). 그 밖은 invalid_redirect_uri.
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
const CLAUDE = "https://claude.ai/api/mcp/auth_callback";

function allowed(u: unknown): u is string {
  if (typeof u !== "string" || u.length > 500) return false;
  if (u === CLAUDE) return true;
  try {
    const x = new URL(u);
    return x.protocol === "http:" && (x.hostname === "localhost" || x.hostname === "127.0.0.1") && !x.username && !x.password && !x.hash;
  } catch { return false; }
}

const err = (error: string, description: string) => Response.json({ error, error_description: description }, { status: 400, headers: CORS });

export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const uris = b?.redirect_uris;
  if (!Array.isArray(uris) || !uris.length || uris.length > 10 || !uris.every(allowed)) return err("invalid_redirect_uri", "redirect_uris not allowed");
  const name = typeof b?.client_name === "string" ? b.client_name.slice(0, 100) : null;
  const row = must(await db().from("oauth_clients").insert({ client_name: name, redirect_uris: uris }).select("client_id,created_at").single()) as { client_id: string; created_at: string };
  return Response.json({
    client_id: row.client_id,
    client_id_issued_at: Math.floor(new Date(row.created_at).getTime() / 1000),
    client_name: name ?? undefined,
    redirect_uris: uris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  }, { status: 201, headers: CORS });
}
export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
