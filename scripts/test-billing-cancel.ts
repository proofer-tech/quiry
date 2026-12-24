// 해지 예약과 취소, 카드 삭제 시험(가짜 rpc, 가짜 fetch). 실행: npx -y tsx scripts/test-billing-cancel.ts
// DB 쪽(해지 예약일 강등, 이벤트)은 scripts/test-billing.sql 이 본다.
import { deleteCard, scheduleCancel, undoCancel } from "../src/lib/billing-cancel";
import { encryptBill } from "../src/lib/payapp";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
(async () => {
  const keys = { PAYAPP_USERID: "u", PAYAPP_LINKKEY: "k", PAYAPP_LINKVAL: "v", PAYAPP_REQUESTKEY: "r", PAYAPP_BILLKEY_SECRET: "secret" };
  const on = { ...keys, PAYAPP_ENABLED: "1" };
  const calls: string[] = [];
  const rpc = (async (fn: string, args: Record<string, unknown>) => { calls.push(fn + ":" + args.p_actor); return (fn === "business_cancel_schedule" ? "scheduled" : fn === "business_cancel_undo" ? "undone" : "deleted") as never; }) as never;
  const own = { isOwner: true, workspaceId: "w", accountId: "a" }, other = { ...own, isOwner: false };
  let fetched = 0; const f = (async () => { fetched++; return new Response("state=1&errorMessage="); }) as never;

  const s = await scheduleCancel(own, rpc);
  ok(s.ok && s.result === "scheduled" && calls[0] === "business_cancel_schedule:a", "해지 예약은 DB 함수를 행위자와 함께 부른다");
  const u = await undoCancel(own, rpc);
  ok(u.ok && u.result === "undone", "해지 취소로 되돌린다");
  const n = calls.length;
  for (const r of [await scheduleCancel(other, rpc), await undoCancel(other, rpc), await deleteCard(other, on, f, rpc, async () => "x")]) ok(!r.ok && r.error === "forbidden", "소유자가 아니면 거절");
  ok(calls.length === n && fetched === 0, "거절된 호출은 DB 도 PayApp 도 부르지 않는다");

  for (const env of [{}, keys, { ...keys, PAYAPP_ENABLED: "0" }]) {
    const r = await deleteCard(own, env, f, rpc, async () => encryptBill("plain", keys));
    ok(!r.ok && r.error === "flag_off", "플래그가 꺼져 있으면 카드 삭제는 flag_off");
  }
  ok(fetched === 0 && calls.length === n, "플래그가 꺼지면 외부 호출 0");

  const none = await deleteCard(own, on, f, rpc, async () => null);
  ok(!none.ok && none.error === "no_card", "카드가 없으면 no_card");

  let body = "";
  const f2 = (async (_u: string, i: { body: string }) => { body = String(i.body); return new Response("state=1&errorMessage="); }) as never;
  const d = await deleteCard(own, on, f2, rpc, async () => encryptBill("plain-bill", keys));
  ok(d.ok && calls.at(-1) === "billing_card_delete:a", "billDelete 성공 뒤 저장한 카드를 지운다");
  ok(body.includes("plain-bill") && !JSON.stringify(d).includes("plain-bill"), "PayApp 에는 복호화한 키를 보내고 응답에는 싣지 않는다");

  const m = calls.length;
  const f3 = (async () => new Response("state=0&errorMessage=fail")) as never;
  const bad = await deleteCard(own, on, f3, rpc, async () => encryptBill("p", keys));
  ok(!bad.ok && calls.length === m, "billDelete 가 실패하면 카드를 지우지 않는다");
})();
