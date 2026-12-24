type Call = { url: string; method: string; body: string };
const calls: Call[] = [];
const OWNER = "aaaaaaaa-0000-0000-0000-000000000001", WS = "11111111-1111-1111-1111-111111111111";
globalThis.fetch = (async (u: unknown, init?: RequestInit) => {
  const url = typeof u === "string" ? u : u instanceof URL ? u.href : (u as Request).url;
  calls.push({ url, method: init?.method ?? "GET", body: init?.body == null ? "" : String(init.body) });
  const J = (v: unknown) => new Response(JSON.stringify(v), { status: 200, headers: { "content-type": "application/json" } });
  if (url.includes("/workspaces?select=id%2Cslug")) return J({ id: WS, slug: "w", name: "W", owner_account_id: OWNER, plan: "business" });
  if (url.includes("/accounts")) return J({ id: "x", email: "e", locale: "ko" });
  if (url.includes("/workspaces?select=plan")) return J({ plan: "business", billing_state: "active", plan_renews_at: "2027-01-25", plan_grace_until: null, plan_cancel_at: null });
  if (url.includes("/workspace_billing_cards")) return J({ card_name: "신한", card_mask: "****4321", registered_at: "2026-12-25" });
  if (url.includes("/payments")) return J([{ kind: "subscription", amount: 42900, status: "paid" }]);
  if (url.endsWith("/rpc/business_cancel_schedule")) return J("scheduled");
  if (url.endsWith("/rpc/business_cancel_undo")) return J("undone");
  return J(null);
}) as typeof fetch;
Object.assign(process.env, { SUPABASE_URL: "http://sb.local", SUPABASE_SECRET_KEY: "sk" });
let fails = 0; const ok = (c: boolean, m: string, x = "") => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", m, x); };
(async () => {
  const { registerBilling } = await import("../../src/lib/mcp/billing");
  const tools: Record<string, (a: unknown, ctx: unknown) => Promise<{ isError?: boolean; content: { text: string }[] }>> = {};
  registerBilling({ registerTool: (n: string, _m: unknown, fn: never) => { tools[n] = fn; } } as never);
  ok(Object.keys(tools).sort().join(",") === "cancel_business_plan,get_billing_status,undo_cancel_business_plan", "MC1 도구 3개 등록, 카드 등록과 결제 실행 도구 없음", Object.keys(tools).join(","));
  const ctx = (acc: string) => ({ http: { authInfo: { extra: { tok: { tokenId: "t", apiTokenId: "t", apiTokenName: "n", workspaceId: WS, accountId: acc, keys: new Set(["contacts.read"]) } } } } });
  for (const n of Object.keys(tools)) {
    calls.length = 0;
    const r = await tools[n]({}, ctx("bbbbbbbb-0000-0000-0000-000000000002"));
    ok(!!r.isError && !calls.some((c) => c.url.includes("/rpc/") || c.url.includes("billing_cards") || c.url.includes("/payments")), `MC2 소유자 아님 ${n}: 거절, 결제 데이터와 RPC 안 읽음`, r.content[0].text.slice(0, 60));
  }
  calls.length = 0;
  const s = await tools.get_billing_status({}, ctx(OWNER));
  const txt = s.content[0].text;
  ok(!s.isError && txt.includes("****4321") && !/enc_bill|encBill|buyer_phone/.test(txt) && !calls.some((c) => c.url.includes("enc_bill")), "MC3 소유자 get_billing_status: 카드사와 가린 번호만, enc_bill 안 읽음", txt.replace(/\s+/g, " ").slice(0, 200));
  const c = await tools.cancel_business_plan({}, ctx(OWNER));
  ok(!c.isError && c.content[0].text.includes("scheduled") && calls.some((x) => x.url.endsWith("/rpc/business_cancel_schedule") && x.body.includes(OWNER)), "MC4 소유자 cancel_business_plan: DB 함수에 행위자 전달");
  const u = await tools.undo_cancel_business_plan({}, ctx(OWNER));
  ok(!u.isError && u.content[0].text.includes("undone"), "MC5 소유자 undo_cancel_business_plan");
  let threw = ""; try { await tools.get_billing_status({}, {}); } catch (e) { threw = (e as Error).message; }
  ok(threw === "unauthorized", "MC6 토큰 없는 호출은 unauthorized", threw);
  console.log(fails ? `FAILS ${fails}` : "ALL PASS"); process.exit(fails ? 1 : 0);
})();
