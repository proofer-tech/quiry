// 개별팩 결제 서버 시험. 가짜 rpc(결제 행 표)와 가짜 PayApp(billPay)만 쓴다. 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-pack-pay.ts
import { startPackSignup, chargePacks, schedulePackRemoval, undoPackRemoval } from "../src/lib/pack-pay";
import { packPayEnabled, encryptBill } from "../src/lib/payapp";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const keys = { PAYAPP_LINKKEY: "K", PAYAPP_LINKVAL: "V", PAYAPP_USERID: "u", PAYAPP_REQUESTKEY: "R", PAYAPP_BILLKEY_SECRET: "B" };
const on = { ...keys, PAYAPP_ENABLED: "1", PACK_PAY_ENABLED: "1", PUBLIC_BASE_URL: "https://q.test" };
const ctx = { isOwner: true, workspaceId: "ws", accountId: "acc", wsSlug: "acme" };
(async () => {
  ok(packPayEnabled(on) && !packPayEnabled({ ...on, PACK_PAY_ENABLED: undefined }) && !packPayEnabled({ ...on, PAYAPP_ENABLED: undefined }) && !packPayEnabled({ ...keys, PACK_PAY_ENABLED: "1" }), "두 플래그가 모두 켜져야 열린다(기본 꺼짐)");
  // 가짜 DB: 요금표 합과 회차 표. 같은 회차는 failed 가 아니면 한 번만 행이 생긴다. 첫 결제가 paid 가 되면 이후는 더하기다.
  const table: Record<string, number> = { form: 14900, term: 9900, tiny: 1000 };
  let rows: { id: string; cycle: string; status: string }[] = [], calls: string[] = [], settled = false;
  let card: unknown[] = [{ enc_bill: encryptBill("BILL", on), buyer_phone: "01012345678" }];
  const rpc = (async (fn: string, a: Record<string, unknown>) => {
    calls.push(fn);
    if (fn === "business_consent_record") return true;
    if (fn === "business_charge_card") return card;
    if (fn === "app_pack_charge_begin") {
      const packs = a.p_packs as string[], sum = packs.reduce((s, p) => s + table[p], 0);
      const mode = settled ? "add" : "start", supply = mode === "start" ? sum : Math.round(sum * 16 / 31), amount = supply + Math.round(supply * 0.1);
      if (a.p_expected !== amount) return null;
      if (mode === "add" && amount < 1000) return { id: null, activated: true, amount, mode, packs };
      const cycle = mode === "start" ? "packinit" : "add:" + packs.join("+");
      if (rows.some((r) => r.cycle === cycle && r.status !== "failed")) return null;
      const id = "pay" + (rows.length + 1); rows.push({ id, cycle, status: "requested" });
      return { id, activated: false, amount, mode, packs };
    }
    if (fn === "app_pack_charge_result") { const r = rows.find((x) => x.id === a.p_pay)!; r.status = a.p_outcome as string; if (a.p_outcome === "paid") settled = true; return r.status; }
    if (fn.startsWith("app_pack_remove")) return fn.endsWith("schedule") ? "scheduled" : "undone";
    throw new Error("unexpected " + fn);
  }) as never;
  let pays: Record<string, unknown>[] = [], mode: "ok" | "decline" | "lost" = "ok";
  const pay = (async (x: Record<string, unknown>) => { pays.push(x); return mode === "ok" ? { ok: true as const, mul_no: "m1", receiptUrl: "", price: String(x.price) } : mode === "decline" ? { ok: false as const, error: "카드 한도" } : { ok: false as const, error: "network", unknown: true as const }; }) as never;
  const d = { rpc, pay, env: on, hasConsent: async () => true, baseUrl: "https://q.test" };
  const run = (c = ctx, packs = ["form"], expected = 16390, dd: any = d) => chargePacks(c, { packs, expected }, dd) as Promise<any>;

  // 첫 시작: 14,900 + VAT 1,490 = 16,390. var1 에 결제 행 id 가 실린다.
  let r = await run();
  ok(r.ok && r.status === "paid" && r.amount === 16390 && pays.length === 1 && pays[0].price === 16390 && String(pays[0].var1) === "ws:apppack:pay1", "첫 시작: 서버 금액으로 billPay, var1 에 결제 행 id");
  // 같은 버튼 두 번(결과 기록 전에 다시 누름)
  settled = false; pays = []; rows = [{ id: "pay1", cycle: "packinit", status: "requested" }];
  r = await run();
  ok(!r.ok && pays.length === 0, "같은 버튼 두 번: 두 번째는 billPay 를 부르지 않는다");
  // 더하기: 9,900 x 16/31 = 5,110 + 511 = 5,621
  settled = true; rows = []; pays = [];
  r = await run(ctx, ["term"], 5621);
  ok(r.ok && r.status === "paid" && pays[0].price === 5621, "더하기: 날수 비례 금액으로 결제");
  r = await run(ctx, ["term"], 5621);
  ok(!r.ok && pays.length === 1, "더하기 같은 버튼 두 번: 두 번 청구하지 않는다");
  rows = []; pays = [];
  r = await run(ctx, ["term"], 9999);
  ok(!r.ok && r.error === "not_available" && !pays.length && !rows.length, "앱 금액이 DB 계산과 다르면 청구하지 않는다");
  // 실패: 아무것도 켜지 않고 오류, 다시 시도할 수 있다
  settled = false; rows = []; pays = []; mode = "decline";
  r = await run();
  ok(!r.ok && r.error === "failed" && rows[0].status === "failed" && !settled, "실패: failed 기록, 켜지 않는다");
  mode = "ok"; r = await run();
  ok(r.ok && rows.length === 2, "실패 뒤 다시 시도하면 새 결제 행으로 결제된다");
  // 응답 유실: unknown 으로 남기고 다시 청구하지 않는다
  settled = false; rows = []; pays = []; mode = "lost";
  r = await run();
  ok(!r.ok && r.error === "unknown" && rows[0].status === "unknown" && !settled, "응답 유실: unknown 기록, 켜지 않는다");
  mode = "ok"; r = await run();
  ok(!r.ok && pays.length === 1, "unknown 인 회차는 자동 재청구하지 않는다");
  // 최소 금액 미만 더하기: 결제 없이 켠다(1,000 x 16/31 = 516 + 52 = 568)
  settled = true; rows = []; pays = [];
  r = await run(ctx, ["tiny"], 568);
  ok(r.ok && r.status === "activated" && !pays.length, "최소 금액 미만 더하기는 결제하지 않고 켠다");
  // 가드
  pays = []; calls = [];
  r = await run({ ...ctx, isOwner: false });
  ok(r.error === "forbidden" && !calls.length, "소유자가 아니면 DB 도 PayApp 도 부르지 않는다");
  r = await run(ctx, ["form"], 16390, { ...d, env: { ...on, PACK_PAY_ENABLED: undefined } });
  ok(r.error === "flag_off" && !calls.length, "플래그가 꺼지면 부르지 않는다");
  r = await run(ctx, ["form"], 16390, { ...d, hasConsent: async () => false });
  ok(r.error === "consent_required" && !calls.length, "동의가 없으면 부르지 않는다");
  card = [];
  r = await run();
  ok(r.error === "no_card" && !calls.includes("app_pack_charge_begin"), "카드가 없으면 결제 행도 만들지 않는다");
  // 1단계
  const reg: Record<string, unknown>[] = [];
  const register = (async (a: Record<string, unknown>) => { reg.push(a); return { ok: true as const, payurl: "https://pay/card" }; }) as never;
  const good = { buyerName: "홍길동", buyerPhone: "010-1234-5678", consent: true };
  calls = []; let s: any = await startPackSignup(ctx, good, { rpc, register, env: on, baseUrl: "https://q.test" });
  ok(s.ok && s.payurl === "https://pay/card" && reg[0].buyerPhone === "01012345678" && String(reg[0].returnUrl) === "https://q.test/console/acme/settings/plan" && calls[0] === "business_consent_record", "카드가 없으면 동의 기록 뒤 카드 등록 주소");
  card = [{ enc_bill: "x", buyer_phone: null }]; reg.length = 0;
  s = await startPackSignup(ctx, good, { rpc, register, env: on });
  ok(s.ok && s.payurl === null && !reg.length, "카드가 있으면 등록 요청 없이 ok");
  s = await startPackSignup(ctx, { ...good, consent: false }, { rpc, register, env: on });
  ok(s.error === "consent_required", "동의 없음은 거절");
  s = await startPackSignup({ ...ctx, isOwner: false }, good, { rpc, register, env: on });
  ok(s.error === "forbidden", "소유자가 아니면 거절");
  calls = [];
  ok((await schedulePackRemoval(ctx, ["form"], { rpc })).ok && (await undoPackRemoval(ctx, ["form"], { rpc })).ok && calls.join() === "app_pack_remove_schedule,app_pack_remove_undo", "빼기 예약과 되돌리기");
  calls = [];
  ok(!(await schedulePackRemoval({ ...ctx, isOwner: false }, ["form"], { rpc })).ok && !calls.length, "소유자가 아니면 빼기 예약 거절");
})();
