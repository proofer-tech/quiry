// 개별팩 결제 서버 시험. 가짜 rpc(결제 행 표)와 가짜 PayApp(billPay)만 쓴다. 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-pack-pay.ts
import { runPackRenewals, startPackSignup, chargePacks, schedulePackRemoval, undoPackRemoval } from "../src/lib/pack-pay";
import { packPayEnabled, encryptBill } from "../src/lib/payapp";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const keys = { PAYAPP_LINKKEY: "K", PAYAPP_LINKVAL: "V", PAYAPP_USERID: "u", PAYAPP_REQUESTKEY: "R", PAYAPP_BILLKEY_SECRET: "B" };
const on = { ...keys, PAYAPP_ENABLED: "1", PACK_PAY_ENABLED: "1", PUBLIC_BASE_URL: "https://q.test" };
const cid = (n: number) => "00000000-0000-0000-0000-" + String(n).padStart(12, "0");
const ctx = { isOwner: true, workspaceId: "ws", accountId: "acc", wsSlug: "acme" };
(async () => {
  ok(packPayEnabled(on) && !packPayEnabled({ ...on, PACK_PAY_ENABLED: undefined }) && !packPayEnabled({ ...on, PAYAPP_ENABLED: undefined }) && !packPayEnabled({ ...keys, PACK_PAY_ENABLED: "1" }), "두 플래그가 모두 켜져야 열린다(기본 꺼짐)");
  // 가짜 DB: 요금표 합과 회차 표. 같은 회차는 failed 가 아니면 한 번만 행이 생긴다. 첫 결제가 paid 가 되면 이후는 더하기다.
  const table: Record<string, number> = { form: 14900, term: 9900, tiny: 1000 };
  let cons: { id: string; used: boolean; packs: string; amount: number; card: boolean }[] = [], rows: { id: string; cycle: string; status: string }[] = [], calls: string[] = [], settled = false;
  let card: unknown[] = [{ enc_bill: encryptBill("BILL", on), buyer_phone: "01012345678" }];
  const rpc = (async (fn: string, a: Record<string, unknown>) => {
    calls.push(fn);
    if (fn === "app_pack_consent_record") { cons.push({ id: cid(cons.length + 1), used: false, packs: (a.p_packs as string[]).join("+"), amount: a.p_expected as number, card: a.p_card_requested === true }); return cid(cons.length); }
    if (fn === "business_charge_card") return card;
    if (fn === "app_pack_charge_begin") {
      const cn = cons.find((x) => x.id === a.p_consent);
      if (!cn || cn.used) return null; // DB 가 동의 한 건을 확인하고 소진한다(묶음과 금액이 같아야 한다)
      const packs = a.p_packs as string[], sum = packs.reduce((s, p) => s + table[p], 0);
      const mode = settled ? "add" : "start", supply = mode === "start" ? sum : Math.round(sum * 16 / 31), amount = supply + Math.round(supply * 0.1);
      if (a.p_expected !== amount || cn.amount !== amount || cn.packs !== [...packs].sort().join("+")) return null;
      if (mode === "add" && amount < 1000) { cn.used = true; return { id: null, activated: true, amount, mode, packs }; }
      const cycle = mode === "start" ? "packinit" : "add:" + packs.join("+");
      if (rows.some((r) => r.cycle === cycle && r.status !== "failed")) return null;
      const id = "pay" + (rows.length + 1); rows.push({ id, cycle, status: "requested" }); cn.used = true;
      return { id, activated: false, amount, mode, packs };
    }
    if (fn === "app_pack_charge_result") { const r = rows.find((x) => x.id === a.p_pay)!; r.status = a.p_outcome as string; if (a.p_outcome === "paid") settled = true; return r.status; }
    if (fn.startsWith("app_pack_remove")) return fn.endsWith("schedule") ? "scheduled" : "undone";
    throw new Error("unexpected " + fn);
  }) as never;
  let pays: Record<string, unknown>[] = [], mode: "ok" | "decline" | "lost" = "ok";
  const pay = (async (x: Record<string, unknown>) => { pays.push(x); return mode === "ok" ? { ok: true as const, mul_no: "m1", receiptUrl: "", price: String(x.price) } : mode === "decline" ? { ok: false as const, error: "카드 한도" } : { ok: false as const, error: "network", unknown: true as const }; }) as never;
  const d = { rpc, pay, env: on, baseUrl: "https://q.test" };
  // 동의는 결제 요청마다 한 건씩 새로 받는다(화면의 동의 확인). 아래 run 은 기본으로 새 동의를 만들고, consent 를 넘기면 그 id 를 쓴다.
  const fresh = (packs: string[], expected: number) => { cons.push({ id: cid(cons.length + 1), used: false, packs: [...packs].sort().join("+"), amount: expected, card: false }); return cid(cons.length); };
  const run = (c = ctx, packs = ["form"], expected = 16390, dd: any = d, consent?: string) => chargePacks(c, { packs, expected, consentId: consent ?? fresh(packs, expected) }, dd) as Promise<any>;

  // 첫 시작: 14,900 + VAT 1,490 = 16,390. var1 에 결제 행 id 가 실린다.
  let r = await run();
  ok(r.ok && r.status === "paid" && r.amount === 16390 && pays.length === 1 && pays[0].price === 16390 && String(pays[0].var1) === "ws:apppack:pay1", "첫 시작: 서버 금액으로 billPay, var1 에 결제 행 id");
  // 같은 버튼 두 번(결과 기록 전에 다시 누름)
  settled = false; pays = []; rows = [{ id: "pay1", cycle: "packinit", status: "requested" }];
  r = await run();
  ok(!r.ok && pays.length === 0, "같은 버튼 두 번: 두 번째는 billPay 를 부르지 않는다");
  // 소진한 동의로는 다시 청구하지 않는다(결제 행이 사라져도, 실패해도)
  rows = []; pays = [];
  const used = fresh(["form"], 16390);
  r = await run(ctx, ["form"], 16390, d, used);
  const n0 = pays.length;
  rows = []; r = await run(ctx, ["form"], 16390, d, used);
  ok(n0 === 1 && !r.ok && pays.length === 1, "소진한 동의 id 로 다시 부르면(결제 행이 없어도) 청구하지 않는다");
  ok(!(await run(ctx, ["form"], 16390, d, fresh(["term"], 5621))).ok && pays.length === 1, "다른 팩 묶음에 한 동의로는 청구하지 않는다");
  ok(!(await run(ctx, ["form"], 16390, d, fresh(["form"], 5621))).ok && pays.length === 1, "다른 금액에 한 동의로는 청구하지 않는다");
  ok((await run(ctx, ["form"], 16390, d, "")).error === "consent_required" && (await run(ctx, ["form"], 16390, d, "x")).error === "consent_required" && pays.length === 1, "동의 id 가 없거나 형식이 틀리면 거절한다");
  settled = false; rows = []; pays = [];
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
  r = await chargePacks(ctx, { packs: ["form"], expected: 16390, consentId: "" }, d as never) as any;
  ok(r.error === "consent_required" && !calls.length, "동의가 없으면 부르지 않는다");
  card = [];
  r = await run();
  ok(r.error === "no_card" && !calls.includes("app_pack_charge_begin"), "카드가 없으면 결제 행도 만들지 않는다");

  // 매달 결제(정기 작업). 가짜 DB: 한 워크스페이스 w1(form 14,900 -> 16,390), 회차 행과 다음 결제일 이동 횟수를 센다.
  {
    let rrows: { id: string; ws: string; cycle: string; status: string; items: unknown; settled: boolean }[] = [], moved = 0, rcalls: string[] = [], wsList = ["w1"];
    const settle = (r: (typeof rrows)[number]) => { if (!r.settled) { r.settled = true; moved++; } };
    const rr = (async (fn: string, a: Record<string, unknown>) => {
      rcalls.push(fn);
      if (fn === "app_pack_charge_due") return wsList.map((w) => ({ workspace_id: w, cycle: "packrenew:2027-02-10", attempt: 1 }));
      if (fn === "business_charge_card") return [{ enc_bill: encryptBill("BILL", on), buyer_phone: "01012345678" }];
      if (fn === "app_pack_renew_begin") {
        if (a.p_expected !== 16390) return null;
        if (rrows.some((x) => x.ws === a.p_ws && x.cycle === a.p_cycle && x.status !== "failed")) return null;
        const row = { id: "r" + (rrows.length + 1), ws: a.p_ws as string, cycle: a.p_cycle as string, status: "requested", items: [{ pack: "form", price: 14900 }], settled: false };
        rrows.push(row); return { id: row.id, amount: 16390, packs: ["form"] };
      }
      if (fn === "app_pack_charge_result") { const r = rrows.find((x) => x.id === a.p_pay)!; if (r.status !== "requested") return r.status; r.status = a.p_outcome as string; if (r.status === "paid") settle(r); return r.status; }
      if (fn === "app_pack_remove_expire" || fn === "app_pack_billing_expire") return 0;
      throw new Error("unexpected " + fn);
    }) as never;
    const prices = (async (w: string) => (w === "bad" ? Promise.reject(new Error("x")) : { form: 14900 })) as never;
    const base = { rpc: rr, env: on, prices, baseUrl: "https://q.test" };
    let rp: Record<string, unknown>[] = [], rmode: "ok" | "decline" | "lost" | "early" = "ok";
    const rpay = (async (x: Record<string, unknown>) => {
      rp.push(x);
      if (rmode === "early") { const row = rrows.find((y) => y.id === String(x.var1).split(":")[2])!; row.status = "paid"; settle(row); } // PayApp 통보가 billPay 응답보다 먼저 도착
      return rmode === "ok" || rmode === "early" ? { ok: true as const, mul_no: "m", receiptUrl: "", price: String(x.price) } : rmode === "decline" ? { ok: false as const, error: "한도" } : { ok: false as const, error: "net", unknown: true as const };
    }) as never;
    const go = (o: Record<string, unknown> = {}) => runPackRenewals({ ...base, pay: rpay, ...o } as never) as Promise<any>;
    let q = await go();
    ok(q.paid === 1 && rp[0].price === 16390 && String(rp[0].var1) === "w1:apppack:r1" && moved === 1 && rcalls.includes("app_pack_billing_expire"), "매달 결제 성공: 요금표 합계로 청구, var1 에 결제 행 id, 만료 처리");
    q = await go();
    ok(q.mismatch === 1 && rp.length === 1, "같은 회차 다시 돌려도 청구하지 않는다");
    rrows = []; rp = []; moved = 0; rmode = "decline"; q = await go();
    ok(q.failed === 1 && rrows[0].status === "failed" && moved === 0, "실패: failed 기록(유예는 DB), 다음 결제일은 옮기지 않는다");
    rmode = "lost"; rrows = []; rp = []; q = await go(); rmode = "ok"; const n1 = rp.length; q = await go();
    ok(rrows[0].status === "unknown" && rp.length === n1, "결과 모름: unknown 기록, 다시 청구하지 않는다");
    rrows = []; rp = []; rcalls = []; q = await go({ env: { ...on, PACK_PAY_ENABLED: undefined } });
    ok(q === null && !rcalls.length && !rp.length, "플래그가 꺼지면 DB 도 PayApp 도 부르지 않는다");
    rrows = []; rp = []; q = await go({ prices: (async () => ({ form: 9999 })) as never });
    ok(q.mismatch === 1 && !rp.length && !rrows.length, "앱 요금표 합계와 DB 가 다르면 청구하지 않는다");
    rrows = []; rp = []; moved = 0; rmode = "early"; wsList = ["bad", "w1"]; q = await go();
    ok(q.paid === 1 && rp.length === 1 && rrows.length === 1 && rrows[0].items && rrows[0].cycle === "packrenew:2027-02-10" && moved === 1, "한 워크스페이스 오류가 다른 곳을 막지 않고, 통보가 먼저 와도 행 하나에 다음 결제일은 한 번만 옮긴다");
    wsList = ["w1"]; rrows = []; rp = []; moved = 0; q = await go({ rpc: (async (fn: string, a: Record<string, unknown>) => { if (fn === "app_pack_charge_due") throw new Error("function does not exist"); return (rr as any)(fn, a); }) as never });
    ok(q.due === 0 && !rp.length, "DB 함수가 없어도 예외 없이 돌아온다");
  }
  // 1단계
  const reg: Record<string, unknown>[] = [];
  const register = (async (a: Record<string, unknown>) => { reg.push(a); return { ok: true as const, payurl: "https://pay/card" }; }) as never;
  const good = { buyerName: "홍길동", buyerPhone: "010-1234-5678", consent: true, packs: ["form"], expected: 16390 };
  calls = []; let s: any = await startPackSignup(ctx, good, { rpc, register, env: on, baseUrl: "https://q.test" });
  ok(s.ok && s.payurl === "https://pay/card" && s.consentId === cid(cons.length) && cons[cons.length - 1].card && reg[0].buyerPhone === "01012345678" && String(reg[0].returnUrl) === "https://q.test/console/acme/settings/plan" && calls.includes("app_pack_consent_record"), "카드가 없으면 동의 기록 뒤 카드 등록 주소");
  card = [{ enc_bill: "x", buyer_phone: null }]; reg.length = 0;
  s = await startPackSignup(ctx, good, { rpc, register, env: on });
  ok(s.ok && s.payurl === null && !reg.length && !cons[cons.length - 1].card, "카드가 있으면 등록 요청 없이 ok, 동의 id 를 돌려준다");
  s = await startPackSignup(ctx, { ...good, packs: [] }, { rpc, register, env: on });
  ok(s.error === "invalid_request", "묶음 없는 동의는 기록하지 않는다");
  s = await startPackSignup(ctx, { ...good, consent: false }, { rpc, register, env: on });
  ok(s.error === "consent_required", "동의 없음은 거절");
  s = await startPackSignup({ ...ctx, isOwner: false }, good, { rpc, register, env: on });
  ok(s.error === "forbidden", "소유자가 아니면 거절");
  calls = [];
  ok((await schedulePackRemoval(ctx, ["form"], { rpc })).ok && (await undoPackRemoval(ctx, ["form"], { rpc })).ok && calls.join() === "app_pack_remove_schedule,app_pack_remove_undo", "빼기 예약과 되돌리기");
  calls = [];
  ok(!(await schedulePackRemoval({ ...ctx, isOwner: false }, ["form"], { rpc })).ok && !calls.length, "소유자가 아니면 빼기 예약 거절");
})();
