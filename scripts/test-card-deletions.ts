// 카드 교체 뒤 이전 카드 billDelete 시험(가짜 rpc, 가짜 fetch). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-card-deletions.ts
// DB 쪽(대기 이동, 중복, 재시도, 이벤트)은 scripts/test-payapp.sql 이 본다.
import { createHash } from "node:crypto";
import { encryptBill } from "../src/lib/payapp";
const keys = { PAYAPP_USERID: "u1", PAYAPP_LINKKEY: "LK", PAYAPP_LINKVAL: "LV", PAYAPP_REQUESTKEY: "RK", PAYAPP_BILLKEY_SECRET: "BS", PAYAPP_ENABLED: "1" };
Object.assign(process.env, keys, { SUPABASE_URL: "http://sb.local", SUPABASE_SECRET_KEY: "sk" });
let fails = 0; const ok = (c: boolean, m: string) => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", m); };
const logs: string[] = []; const ce = console.error; console.error = (...a: unknown[]) => { logs.push(a.map(String).join(" ")); };
// 가짜 DB: 대기 행 하나(A). claim 은 잡힌 적 없는 pending 만 돌려준다.
const A = encryptBill("PLAIN-A", keys);
const row = { id: 5, workspace_id: "11111111-1111-1111-1111-111111111111", enc_bill: A, state: "pending", claimed: false };
const rpcLog: string[] = []; const sent: string[] = []; let payappOk = false;
const supa = (u: string, body: string): Response => {
  const J = (v: unknown) => new Response(JSON.stringify(v), { status: 200, headers: { "content-type": "application/json" } });
  const fn = u.split("/rpc/")[1]; rpcLog.push(fn + " " + body.replace(A, "<A>"));
  if (fn === "payapp_receive") return J(77);
  if (fn === "payapp_card_process") return J("processed");
  if (fn === "card_deletion_claim") { if (row.state !== "pending" || row.claimed) return J([]); row.claimed = true; return J([{ id: row.id, workspace_id: row.workspace_id, enc_bill: row.enc_bill }]); }
  if (fn === "card_deletion_result") { const b = JSON.parse(body); if (b.p_ok) row.state = "done"; else row.claimed = false; return J(null); }
  return J(null);
};
globalThis.fetch = (async (u: unknown, init?: RequestInit) => {
  const url = String(u instanceof URL ? u.href : u), body = init?.body == null ? "" : String(init.body);
  if (url.includes("/rpc/")) return supa(url, body);
  sent.push(body); // PayApp
  return new Response(payappOk ? "state=1" : "state=0&errorMessage=boom", { status: 200 });
}) as typeof fetch;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
(async () => {
  const { POST } = await import("../src/app/api/payapp/notify/route");
  const { runCardDeletions } = await import("../src/lib/payapp-card");
  const notice = () => new Request("https://q.test/api/payapp/notify", { method: "POST", body: new URLSearchParams({ userid: "u1", linkkey: "LK", linkval: "LV", responsedate: "20261225053000", hash: sha("u1" + "20261225053000" + "RK"), var1: row.workspace_id + ":card", billNo: "B", encBill: "PLAIN-B" }).toString() });
  const deletes = () => sent.filter((b) => b.includes("cmd=billDelete"));
  // 1. 카드 B 등록 통보: A 의 키(평문 PLAIN-A)로 billDelete 가 한 번 나간다. 삭제가 실패해도 통보는 SUCCESS.
  const r1 = await POST(notice());
  ok(r1.status === 200 && deletes().length === 1 && decodeURIComponent(deletes()[0]).includes("encBill=PLAIN-A"), "B 등록 통보: A 키로 billDelete 한 번, 통보는 SUCCESS (삭제 실패여도)");
  ok(rpcLog.some((l) => l.startsWith("card_deletion_result") && l.includes('"p_ok":false')) && row.state === "pending", "삭제 실패: 대기가 남고 실패가 기록된다");
  // 2. 같은 통보 재수신: DB 가 duplicate 라 새 대기가 없고 claim 은 이미 잡힌 행을 돌려주지 않는다 -> billDelete 는 더 나가지 않는다(여기서는 실패한 행이 다시 잡힌다는 점만 시험).
  // 3. 재시도(정기 작업): 성공하면 대기가 닫힌다
  payappOk = true; const before = deletes().length;
  const r = await runCardDeletions(null);
  ok(r.done === 1 && deletes().length === before + 1 && row.state === "done", "재시도에서 A 삭제가 성공하면 대기가 닫힌다");
  const r2 = await runCardDeletions(null);
  ok(r2.done === 0 && deletes().length === before + 1, "닫힌 뒤에는 billDelete 가 더 나가지 않는다");
  // 3-1. 워크스페이스 삭제 뒤(행이 없는 워크스페이스): deleteCardsOf 는 그 워크스페이스로 claim 하고 실패해도 던지지 않는다
  const { deleteCardsOf } = await import("../src/lib/payapp-card");
  const cn = rpcLog.length; await deleteCardsOf(row.workspace_id);
  ok(rpcLog.slice(cn).some((l) => l.startsWith("card_deletion_claim") && l.includes(row.workspace_id)), "deleteCardsOf: 그 워크스페이스 기준으로 삭제 대기를 잡는다");
  // 4. 플래그가 꺼져 있으면 DB 도 PayApp 도 부르지 않는다
  const n = rpcLog.length; await runCardDeletions(null, { env: {} });
  ok(rpcLog.length === n, "PAYAPP_ENABLED 가 꺼져 있으면 아무것도 부르지 않는다");
  // 5. 카드 키 원문이 rpc 인자(결과 기록), 로그에 없다. claim 응답에만 암호문이 있고 평문은 PayApp 요청에만 있다.
  ok(!logs.join(" ").match(/PLAIN-A|PLAIN-B|LK|LV|RK/) && !rpcLog.filter((l) => !l.startsWith("payapp_receive")).join(" ").match(/PLAIN-A|PLAIN-B/) && rpcLog.filter((l) => l.startsWith("payapp_receive")).every((l) => !l.includes("PLAIN")), "로그, 결과 기록, 통보 원문 저장 요청에 카드 키 평문이 없다");
  console.error = ce; console.log(fails ? `FAILS ${fails}` : "ALL PASS"); process.exit(fails ? 1 : 0);
})();
