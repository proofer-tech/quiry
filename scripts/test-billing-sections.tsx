// 요금제 화면 결제 관리 세 구역(시안 SettingsPlanBilling): 순서, 정기 결제 줄, 팩별 단추, 소유자가 아닐 때의 모습을 고정한다.
import assert from "node:assert/strict";
import React from "react";
import { createRequire } from "node:module";
import { renderToStaticMarkup as r } from "react-dom/server";
import type { BillView } from "../src/app/console/[ws]/settings/plan/BillingPanel";

// 단추가 부르는 서버 액션 모듈이 server-only 를 들여온다. 그리기만 하므로 빈 모듈로 바꾼다(test-mcp-listen 과 같은 방법)
const req = createRequire(import.meta.url);
req.cache[req.resolve("server-only")] = { id: "server-only", filename: "server-only", loaded: true, exports: {}, children: [], paths: [] } as never;
process.env.SUPABASE_URL = "http://fake.local"; process.env.SUPABASE_SECRET_KEY = "x";
const { default: BillingPanel } = await import("../src/app/console/[ws]/settings/plan/BillingPanel");

const base: BillView = { isOwner: true, plan: "business", state: "active", nextAt: "2027-01-25T00:00:00+09:00", graceUntil: null, cancelAt: null, card: { name: "비씨카드", mask: "**** 1947" }, payments: [] };
const h2 = (s: string) => [...s.matchAll(/<h2>([^<]*)<\/h2>/g)].map((m) => m[1]);
const biz = r(<BillingPanel locale="ko" ws="w" v={base} />);
assert.deepEqual(h2(biz), ["정기 결제", "결제 카드", "결제 내역"], "세 구역 순서");
assert.match(biz, /Business\+ 월 42,900원.*VAT 포함\. 다음 결제일은 2027년 1월 25일이에요\..*해지하기/);
assert.doesNotMatch(biz, /통합팩/);

const off = r(<BillingPanel locale="ko" ws="w" v={{ ...base, cancelAt: "2027-01-25T00:00:00+09:00" }} />);
assert.match(off, /Business\+ 해지 예정.*2027년 1월 25일까지 그대로 쓸 수 있고.*해지 취소/);
assert.doesNotMatch(off, /해지하기/);

const due = r(<BillingPanel locale="ko" ws="w" v={{ ...base, state: "past_due", graceUntil: "2027-02-01T00:00:00+09:00" }} />);
assert.match(due, /role="alert".*1월 25일 결제 실패.*2월 1일까지 다시 시도하고/);
assert.match(due, /VAT 포함\. 1월 25일 결제분이 남아 있어요\./);

const free = r(<BillingPanel locale="ko" ws="w" v={{ ...base, plan: "free", nextAt: null }} />);
assert.deepEqual(h2(free), ["결제 카드", "결제 내역"], "Free 이고 개별팩이 없으면 정기 결제 구역이 없다");
assert.match(free, /비씨카드 \*\*\*\* 1947.*지금은 결제에 쓰지 않아요\./);
assert.deepEqual(h2(r(<BillingPanel locale="ko" ws="w" v={{ ...base, plan: "free", nextAt: null, card: null }} />)), ["결제 내역"], "Free 이고 카드가 없으면 카드 구역이 없다");
assert.doesNotMatch(biz, /카드 바꾸기/);
assert.match(biz, />삭제</);
assert.match(biz, /Business\+ 정기 결제와 크레딧 충전에 써요\./);
assert.match(off, /1월 25일부터는 결제에 쓰지 않아요\./);
const nocard = r(<BillingPanel locale="ko" ws="w" v={{ ...base, card: null }} />);
assert.match(nocard, /등록된 카드 없음.*2027년 1월 25일 결제 전에 카드를 등록해 주세요\. 그때까지 자동 충전은 멈춰요\..*카드 등록/);
assert.doesNotMatch(nocard, />삭제</);
const hist: BillView = { ...base, payments: [
  { kind: "app_pack", amount: 38280, status: "paid", at: "2026-12-30T01:00:00+09:00", items: [{ pack: "chat", price: 19900 }, { pack: "form", price: 14900 }] },
  { kind: "subscription", amount: 42900, status: "paid", at: "2026-12-25T01:00:00+09:00", items: [] },
  { kind: "pack", amount: 5390, status: "cancelled", at: "2026-12-25T02:00:00+09:00", items: [] },
  { kind: "subscription", amount: 42900, status: "failed", at: "2027-01-25T01:00:00+09:00", items: [] },
  { kind: "pack", amount: 1000, status: "refunded", at: "2026-11-01T01:00:00+09:00", items: [] },
  { kind: "pack", amount: 1000, status: "requested", at: "2026-10-01T01:00:00+09:00", items: [] },
].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)), pack: { nextAt: null, monthly: 0, items: [] } }; // 서버가 최근 순으로 보낸다
const hs = r(<BillingPanel locale="ko" ws="w" v={hist} />);
assert.equal((hs.match(/<table/g) ?? []).length, 1, "표 하나");
const order = [...hs.matchAll(/<tr><td[^>]*>([^<]*)</g)].map((m) => m[1]);
assert.deepEqual(order, ["2027. 1. 25.", "2026. 12. 30.", "2026. 12. 25.", "2026. 12. 25.", "2026. 11. 1.", "2026. 10. 1."], "날짜순");
assert.match(hs, /개별팩 월 요금 <small[^>]*>chat, form<\/small>/);
assert.match(hs, /<span class="q-was">5,390원<\/span>.*취소/);
assert.match(hs, /<span class="q-was">1,000원<\/span>.*환불/);
assert.match(hs, /확인 중/);
assert.match(hs, /q-chip danger">실패/);

const pack: BillView = { ...base, plan: "free", nextAt: null, pack: { nextAt: "2027-01-25T00:00:00+09:00", monthly: 38280, payments: [], items: [
  { pack: "chat", removeAt: null, price: 19900, credits: 500000 },
  { pack: "form", removeAt: "2027-01-25T00:00:00+09:00", price: 14900, credits: 400000 },
] } };
const pk = r(<BillingPanel locale="ko" ws="w" v={pack} />);
assert.match(pk, /chat 개별팩 월 19,900원.*VAT 별도\. 매달 50만 크레딧.*>빼기<.*form 개별팩 빼기 예정.*빼기 취소.*다음 결제 21,890원.*2027년 1월 25일에 한 번에 결제해요/);

const member = r(<BillingPanel locale="ko" ws="w" v={{ ...base, isOwner: false }} />);
assert.doesNotMatch(member, /<button/, "소유자가 아니면 단추가 없다");
assert.match(member, /카드와 해지는 워크스페이스 소유자만 바꿀 수 있어요\./);
assert.deepEqual(h2(r(<BillingPanel locale="en" ws="w" v={pack} />)), ["Recurring payments", "Payment card", "Payment history"]);
console.log("billing-sections ok");

// 개별팩 유예 안내: 카드가 있으면 확인하라고, 없으면 등록하라고 적는다. 유예가 없으면 안내가 없다.
const gp: BillView = { ...base, plan: "free", card: { name: "비씨카드", mask: "**** 1947" }, pack: { nextAt: null, monthly: 0, items: [{ pack: "chat", removeAt: null, price: 19900, credits: 0 }], graceUntil: "2027-01-01T09:00:00+09:00" } };
const g1 = r(<BillingPanel locale="ko" ws="w" v={gp} />);
assert.match(g1, /개별팩 결제 실패.*1월 1일까지 다시 시도.*Free로 바뀌어요.*카드를 삭제하고 새 카드/);
assert.match(r(<BillingPanel locale="ko" ws="w" v={{ ...gp, card: null }} />), /등록된 카드가 없어서.*1월 1일까지 아래에서 카드를 등록/);
assert.doesNotMatch(r(<BillingPanel locale="ko" ws="w" v={{ ...gp, pack: { ...gp.pack!, graceUntil: null } }} />), /개별팩 결제 실패/);
assert.match(r(<BillingPanel locale="en" ws="w" v={gp} />), /Single pack payment failed.*retry until/);

// 개별팩 유예 중: 다음 결제 줄은 지난 실패일을 남은 결제분으로 적고, 카드가 없으면 카드 구역도 유예 끝 날짜를 기한으로 적는다(4c0de534).
const gn: BillView = { ...gp, pack: { ...gp.pack!, nextAt: "2026-12-25T00:00:00+09:00", graceUntil: "2027-01-01T00:00:00+09:00" } };
const g2 = r(<BillingPanel locale="ko" ws="w" v={gn} />);
assert.match(g2, /다음 결제 21,890원.*VAT 포함\. 12월 25일 결제분이 남아 있어요\./);
assert.doesNotMatch(g2, /한 번에 결제해요/);
const g3 = r(<BillingPanel locale="ko" ws="w" v={{ ...gn, card: null }} />);
assert.match(g3, /등록된 카드 없음.*1월 1일까지 카드를 등록해 주세요\. 그때까지 자동 충전은 멈춰요\./);
assert.doesNotMatch(g3, /결제 전에 카드를 등록/);
assert.match(r(<BillingPanel locale="en" ws="w" v={{ ...gn, card: null }} />), /Register a card by January 1\./);
console.log("billing-sections grace ok");
