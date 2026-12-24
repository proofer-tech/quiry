import { createHash } from "node:crypto";
type Call = { url: string; method: string; body: string };
const calls: Call[] = [];
let processResult = "processed";
globalThis.fetch = (async (u: unknown, init?: RequestInit) => {
  const url = typeof u === "string" ? u : u instanceof URL ? u.href : (u as Request).url;
  const body = init?.body == null ? "" : String(init.body);
  calls.push({ url, method: init?.method ?? "GET", body });
  const J = (v: unknown, s = 200) => new Response(JSON.stringify(v), { status: s, headers: { "content-type": "application/json" } });
  if (url.endsWith("/rpc/payapp_receive")) return J(77);
  if (url.endsWith("/rpc/payapp_process") || url.endsWith("/rpc/payapp_card_process")) return J(processResult);
  if (url.includes("/payapp_notices")) return J({ raw: { var1: "11111111-1111-1111-1111-111111111111:pack", price: "24200" }, error: "amount_mismatch", mul_no: "M9" });
  return J(null);
}) as typeof fetch;
Object.assign(process.env, { SUPABASE_URL: "http://sb.local", SUPABASE_SECRET_KEY: "sk", PAYAPP_USERID: "u1", PAYAPP_LINKKEY: "LK", PAYAPP_LINKVAL: "LV", PAYAPP_REQUESTKEY: "RK", PAYAPP_BILLKEY_SECRET: "BS" });
let fails = 0; const ok = (c: boolean, m: string, x = "") => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", m, x); };
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const form = (o: Record<string, string>) => new Request("https://q.test/api/payapp/notify", { method: "POST", body: new URLSearchParams(o).toString() });
const good = (o: Record<string, string>) => ({ userid: "u1", linkkey: "LK", linkval: "LV", responsedate: "20261225053000", hash: sha("u1" + "20261225053000" + "RK"), ...o });
const rpcNames = () => calls.filter((c) => c.url.includes("/rpc/")).map((c) => c.url.split("/rpc/")[1]);
const recvBody = () => JSON.parse(calls.find((c) => c.url.endsWith("/rpc/payapp_receive"))!.body);
(async () => {
  const { POST } = await import("../../src/app/api/payapp/notify/route");
  // 위조 hash
  for (const [name, o] of [["hash 위조", good({ hash: "00" })], ["userid 다름", good({ userid: "u2" })], ["responsedate 없음", { ...good({}), responsedate: "" }], ["linkval 다름", good({ linkval: "x" })]] as const) {
    calls.length = 0;
    const r = await POST(form({ ...o, pay_state: "4", mul_no: "M1", price: "24200", var1: "w:pack" }));
    ok(r.status === 401 && rpcNames().join(",") === "payapp_receive" && recvBody().p_verified === false, `RT1 ${name}: 401, 처리 함수 안 부름`, `${r.status} ${rpcNames()}`);
  }
  calls.length = 0;
  const r1 = await POST(form(good({ pay_state: "4", mul_no: "M1", price: "24200", var1: "w:pack" })));
  const raw1 = recvBody().p_raw;
  ok(r1.status === 200 && (await r1.text()) === "SUCCESS" && rpcNames().join(",") === "payapp_receive,payapp_process", "RT2 검증 통과 통보: SUCCESS, payapp_process", rpcNames().join(","));
  ok(!("linkkey" in raw1) && !("linkval" in raw1) && !("hash" in raw1), "RT3 저장 원문에 linkkey linkval hash 없음", Object.keys(raw1).join(","));
  calls.length = 0;
  const r2 = await POST(form(good({ var1: "w:card", billNo: "B1", encBill: "PLAINENC", card_name: "신한", cardno: "1234" })));
  const raw2 = recvBody().p_raw;
  ok(r2.status === 200 && rpcNames().join(",") === "payapp_receive,payapp_card_process" && !JSON.stringify(calls).includes("PLAINENC") && String(raw2.encBillCt).startsWith("v1."), "RT4 카드 통보: encBill 평문이 어떤 요청에도 실리지 않고 암호문으로 저장, payapp_card_process", rpcNames().join(","));
  calls.length = 0; processResult = "duplicate";
  const r3 = await POST(form(good({ pay_state: "4", mul_no: "M1", price: "24200", var1: "w:pack" })));
  ok(r3.status === 200 && (await r3.text()) === "SUCCESS", "RT5 duplicate 는 SUCCESS(재전송 멈춤)");
  calls.length = 0; processResult = "failed";
  const errs: string[] = []; const ce = console.error; console.error = (...a: unknown[]) => { errs.push(a.map(String).join(" ")); };
  const r4 = await POST(form(good({ pay_state: "4", mul_no: "M9", price: "24200", var1: "11111111-1111-1111-1111-111111111111:pack" })));
  console.error = ce;
  ok(r4.status === 500 && calls.some((c) => c.url.includes("/payapp_notices")), "RT6 failed: 500(재전송 요청) + 운영자 알림 경로가 통보를 읽는다", `${r4.status} ${calls.map((c) => c.url.replace("http://sb.local/rest/v1/", "")).join(" | ")}`);
  ok(!errs.join(" ").match(/LK|LV|RK|PLAINENC/), "RT7 오류 로그에 비밀값 없음", errs.join(" / ").slice(0, 300));
  calls.length = 0; processResult = "failed";
  const r5 = await POST(form(good({ var1: "w:card", billNo: "B1", encBill: "PLAINENC" })));
  ok(r5.status === 500 && !calls.some((c) => c.url.includes("/payapp_notices")), "RT8 카드 통보 실패는 500, 지급 실패 알림 없음");
  console.log(fails ? `FAILS ${fails}` : "ALL PASS"); process.exit(fails ? 1 : 0);
})();
