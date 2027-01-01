// 지급 실패 알림(운영자, 결제한 고객)의 콘솔 url 이 https:// 주소인지 확인한다. DB 불필요.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-payapp-alert-url.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const CUSTOMER = "11111111-1111-1111-1111-111111111111", OPERATOR = "22222222-2222-2222-2222-222222222222";
const urls: string[] = [];
const srv = createServer((req, res) => {
  let raw = ""; req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const u = new URL(req.url!, "http://x"), table = u.pathname.split("/").pop();
    let out: unknown = [];
    if (table === "payapp_notices") out = [{ raw: { var1: `${CUSTOMER}:x` }, error: "boom", mul_no: "1" }];
    else if (table === "workspaces") {
      const id = u.searchParams.get("id")?.replace("eq.", "") ?? OPERATOR; // slug 로 찾으면 운영 워크스페이스
      const ws = { id, slug: id === CUSTOMER ? "customer" : "proofer", name: "ws", owner_account_id: null };
      out = req.headers.accept?.includes("vnd.pgrst.object") ? ws : [ws];
    } else if (table === "notifications" && req.method === "POST") { const row = JSON.parse(raw); urls.push(row.payload.url); out = { id: urls.length, ...row }; }
    res.setHeader("content-type", "application/json"); res.end(JSON.stringify(out));
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";
delete process.env.PUBLIC_BASE_URL; delete process.env.OPERATOR_WORKSPACE_SLUG;
console.error = () => {}; // 알릴 통로가 없다는 로그

const { alertPaymentFailed } = await import("../src/lib/notify/operator");
await alertPaymentFailed(1);
assert.deepEqual(urls, ["https://quiry.me/console/proofer", "https://quiry.me/console/customer/settings/plan"]);
srv.close(); console.log("payapp-alert-url ok");
