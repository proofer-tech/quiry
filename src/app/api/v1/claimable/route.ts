import { createClaimable } from "@/lib/claimable";
import { logged } from "@/lib/access-log";

export const dynamic = "force-dynamic";

// 가입 없이 먼저 붙기: 코딩 AI 가 임시 워크스페이스를 받는다. 인증 없음(빈도는 IP 별로 제한).
// POST { origin, modules?: ["chat", ...], ref? } -> { workspace, site, install_code, claim_url, expires_at, limits, tell_user, claim_url_handling }
// 6자리 연결 코드는 응답에 넣지 않는다(미리보기 주소의 위젯 띠에만 보인다).
async function POST_(req: Request) {
  let b: unknown = null;
  try { b = await req.json(); } catch { /* 아래에서 400 */ }
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "";
  try {
    const r = await createClaimable(b, ip);
    return Response.json(r.body, { status: r.status, headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error("claimable", e instanceof Error ? e.message : e);
    return Response.json({ error: "server_error", message: "Try again later." }, { status: 500 });
  }
}

export const POST = logged("api", POST_);