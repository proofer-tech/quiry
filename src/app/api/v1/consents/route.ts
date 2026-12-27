import { lookupToken, throttle } from "@/lib/mcp/auth";
import { contactInScope, T, type Tok } from "@/lib/mcp/guard";
import { MAX_ENTRIES, authorize, consentBlocked, consentStatus, dbDeps, writeConsents } from "@/lib/consent-api";
import { logged } from "@/lib/access-log";

export const dynamic = "force-dynamic";

// 수신 동의 API. 토큰과 권한은 MCP 와 같다(읽기 term.read, 쓰기 term.write). 쓰기는 cmd_consent 로만 하고 대량(entries 배열)을 받는다.
// GET  ?external_id=<회원 id> 또는 ?contact_id=<uuid>, 선택 &item=<항목 키> -> { contact_id, items: [{ item_id, key, name, status: granted|withdrawn|none, at, version }] }
// text_version 을 비우면 occurred_at 의 한국 날짜(없으면 오늘)에 시행 중인 버전, 없으면 가장 빠른 시행 예정 버전에 붙는다
// POST { entries: [{ external_id | contact_id, item, action: grant|withdraw, occurred_at?, text_version?, source?: api|import, path?, evidence?, ip? }] } 또는 항목 하나를 그대로 -> { results: [...] }
// path(200자), evidence(1000자), ip(동의한 사람의 v4/v6)는 증빙에 저장한다. 호출한 서버의 IP 는 따로 남는다
// 웹훅, 재시도, 멱등키는 아직 없다(ponytail: 같은 항목을 다시 보내면 이벤트가 하나 더 쌓인다)
const fail = (status: number, error: string, message: string) => Response.json({ error, message }, { status });

async function auth(req: Request, key: string): Promise<Tok | Response> {
  const a = await authorize(lookupToken, req.headers.get("authorization"), key);
  if (!("t" in a)) return fail(a.status, a.error, a.message);
  const limited = await throttle(a.t, req);
  if (limited) return limited;
  if (await consentBlocked(a.t.workspaceId)) return fail(403, "workspace_locked", T("mcp.error.workspaceLocked"));
  return a.t;
}

async function GET_(req: Request) {
  const t = await auth(req, "term.read");
  if (t instanceof Response) return t;
  const q = new URL(req.url).searchParams;
  const r = await consentStatus(dbDeps((id) => contactInScope(t, id)), t.workspaceId, { contact_id: q.get("contact_id") ?? undefined, external_id: q.get("external_id") ?? undefined }, q.get("item") ?? undefined);
  if ("error" in r) return r.error === "bad_request" ? fail(400, "bad_request", "Give exactly one of contact_id (uuid) or external_id.") : fail(404, r.error, r.error === "item_not_found" ? "Consent item not found." : "Customer not found.");
  return Response.json(r);
}

async function POST_(req: Request) {
  const t = await auth(req, "term.write");
  if (t instanceof Response) return t;
  let b: unknown = null;
  try { b = await req.json(); } catch { /* 아래에서 400 */ }
  const entries = Array.isArray(b) ? b : b && typeof b === "object" && "entries" in b ? (b as { entries: unknown }).entries : b && typeof b === "object" ? [b] : null;
  try {
    const results = await writeConsents(dbDeps((id) => contactInScope(t, id)), t.workspaceId, t.accountId, entries, { via: "api", token_id: t.apiTokenId }, Date.now());
    return Response.json({ results }, { status: results.every((x) => x.ok) ? 201 : results.some((x) => x.ok) ? 207 : 400 });
  } catch (e) {
    if (e instanceof RangeError) return fail(400, "bad_request", `entries must be an array of 1 to ${MAX_ENTRIES} items.`);
    throw e;
  }
}

export const GET = logged("api", GET_);
export const POST = logged("api", POST_);