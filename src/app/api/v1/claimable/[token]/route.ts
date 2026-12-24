import { claimPeek, claimVerify, claimConnect, claimReport, type ClaimTarget } from "@/lib/claimable";
import { currentUser, ensureAccount } from "@/lib/console-auth";
import { authGuard, AuthUnavailable } from "@/lib/auth-user";
import { db, must, rpc } from "@/lib/db";
import { logged } from "@/lib/access-log";

export const dynamic = "force-dynamic";
const H = { "cache-control": "no-store" };
const ipOf = (req: Request) => (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "";
const send = (r: { status: number; body: Record<string, unknown> }) => Response.json(r.body, { status: r.status, headers: H });

// GET: 링크 상태. 코드 전에는 상태와 사이트 주소뿐(연결된 링크는 연결 시각만)
async function GET_(_: Request, { params }: { params: Promise<{ token: string }> }) {
  try { return send(await claimPeek((await params).token)); } catch (e) { return fail(e); }
}

// POST { action: "verify", code } 코드 확인(오입력은 센다, 5번째 오류에 잠김)
// POST { action: "connect", code, target: { workspace } | { name, slug } } 로그인한 계정에 연결
// POST { action: "report", note? } 연결된 링크의 신고 접수(기록만)
async function POST_(req: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    let b: Record<string, unknown> = {};
    try { b = (await req.json()) ?? {}; } catch { /* 빈 본문 */ }
    const ip = ipOf(req);
    if (b.action === "report") return send(await claimReport(token, b.note, ip));
    if (b.action === "verify") return send(await claimVerify(token, b.code));
    if (b.action !== "connect") return Response.json({ error: "bad_action" }, { status: 400, headers: H });
    const user = await currentUser();
    if (!user) return Response.json({ error: "login_required" }, { status: 401, headers: H });
    const account = await ensureAccount(user);
    const t = (b.target && typeof b.target === "object" ? b.target : {}) as Record<string, unknown>;
    const target = (typeof t.workspace === "string" ? { workspace: t.workspace } : { name: String(t.name ?? ""), slug: String(t.slug ?? "") }) as ClaimTarget;
    // 기존 워크스페이스에 사이트를 더하는 권한: 소유자이거나 site.manage
    const canAddSite = async (wsId: string) => {
      const w = must(await db().from("workspaces").select("owner_account_id").eq("id", wsId).maybeSingle()) as { owner_account_id: string | null } | null;
      if (w?.owner_account_id === account.id) return true;
      const keys = await rpc<(string | { account_permissions: string })[]>("account_permissions", { p_account: account.id, p_ws: wsId });
      return keys.some((k) => (typeof k === "string" ? k : k.account_permissions) === "site.manage");
    };
    return send(await claimConnect(token, b.code, account.id, target, canAddSite, ip));
  } catch (e) { return fail(e); }
}

function fail(e: unknown) {
  if (e instanceof AuthUnavailable) throw e; // authGuard 가 503 으로
  console.error("claim", e instanceof Error ? e.message : e);
  return Response.json({ error: "server_error", message: "Try again later." }, { status: 500, headers: H });
}

// 인증 서버 오류는 401 이 아닌 503
export const GET = logged("api", authGuard(GET_));
export const POST = logged("api", authGuard(POST_));
