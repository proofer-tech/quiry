import "server-only";
import { assertCan, type ConsoleCtx } from "./console-auth";
import { addDomain, checkDomain, domainErrorStatus, listDomains, removeDomain } from "./send-domains";

// 센드 도메인 콘솔 op(콘솔 route 가 넘긴다): send-domain-list 는 send.read, add/check/remove 는 send.write.
// 센드 서비스 끔은 막지 않고(services-on.ts 의 정해진 방침), 잠긴 워크스페이스는 쓰기만 막는다. 모든 조회와 쓰기는 ctx.workspace.id 로 묶인다.
const OPS = ["send-domain-list", "send-domain-add", "send-domain-check", "send-domain-remove"];
export type DomainOpResult = { status: number; body: unknown };

export async function sendDomainOp(ctx: ConsoleCtx, op: string, b: Record<string, unknown>): Promise<DomainOpResult | null> {
  if (!OPS.includes(op)) return null;
  const read = op === "send-domain-list";
  assertCan(ctx, read ? "send.read" : "send.write");
  if (!read && ctx.workspace.locked_at) return { status: 403, body: { error: "locked" } };
  const ws = ctx.workspace.id, actor = { type: "operator", id: ctx.account.id };
  const domain = typeof b.domain === "string" ? b.domain.slice(0, 300) : "";
  try {
    if (read) return { status: 200, body: { domains: await listDomains(ws) } };
    if (!domain) return { status: 400, body: { error: "bad_request" } };
    if (op === "send-domain-add") return { status: 200, body: { domain: await addDomain(ws, domain, actor) } };
    if (op === "send-domain-check") return { status: 200, body: { domain: await checkDomain(ws, domain.trim().toLowerCase(), actor) } };
    await removeDomain(ws, domain.trim().toLowerCase(), actor);
    return { status: 200, body: { ok: true } };
  } catch (e) {
    const k = domainErrorStatus(e);
    if (k) return { status: k.status, body: { error: k.code } };
    throw e;
  }
}
