import "server-only";
import { z } from "zod";
import { billingStatus, scheduleCancel, undoCancel } from "../billing-cancel";
import { err, json, mcpCtx, T, tokOf, type Srv, type Tok } from "./guard";

// 결제 상태 조회와 해지 예약과 취소. 워크스페이스 소유자만 쓴다(콘솔 settings/plan 과 같다). 카드 등록, 카드 삭제, 결제 실행은 도구로 열지 않는다(사람이 결제창과 콘솔에서 한다).
// 응답에는 카드사와 가린 번호만 싣고 encBill 은 읽지도 않는다. 해지와 취소의 이벤트는 DB 함수가 같은 트랜잭션에서 남긴다.
async function actor(t: Tok) {
  const c = await mcpCtx(t);
  return { isOwner: c.isOwner, workspaceId: t.workspaceId, accountId: t.accountId };
}
const ownerOnly = () => err(T("mcp.error.ownerOnly"));

export function registerBilling(server: Srv) {
  const tool = (name: string, i18n: string, fn: (t: Tok) => Promise<unknown>) =>
    server.registerTool(name, { title: T(`mcp.${i18n}.title`), description: T(`mcp.${i18n}.description`), inputSchema: z.object({}) }, (async (_a: unknown, ctx: unknown) => fn(tokOf(ctx))) as never);

  tool("get_billing_status", "billingStatus", async (t) => {
    const r = await billingStatus(await actor(t));
    return r.ok ? json(r) : r.error === "forbidden" ? ownerOnly() : err(r.error);
  });
  tool("cancel_business_plan", "cancelBusiness", async (t) => {
    const r = await scheduleCancel(await actor(t));
    return r.ok ? json(r) : r.error === "forbidden" ? ownerOnly() : err(r.error);
  });
  tool("undo_cancel_business_plan", "undoCancelBusiness", async (t) => {
    const r = await undoCancel(await actor(t));
    return r.ok ? json(r) : r.error === "forbidden" ? ownerOnly() : err(r.error);
  });
}
