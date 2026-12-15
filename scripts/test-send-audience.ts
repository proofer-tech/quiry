// quiry 센드 받는 사람 조건 정리와 옛 형식 변환 시험. 실행: NODE_OPTIONS=--conditions=react-server npx tsx scripts/test-send-audience.ts
import assert from "node:assert/strict";
import { cleanCond, cleanIds, condQuery, finalIds } from "../src/lib/send-audience";
import { cleanAudience } from "../src/lib/send-data";

const U = "0b1f3a52-7c1e-4d0a-9d6e-1a2b3c4d5e6f";
const c = cleanCond({ site: [U, "x"], tag: [U], contact: ["email", "fax"], mail: ["on", "off", "gone"], seen: "7d", src: ["widget", "x"], field: { [U]: "A", bad: "B" }, extra: 1 });
assert.deepEqual(c, { site: [U], tag: [U], contact: ["email"], mail: ["on", "off"], src: ["widget"], seen: "7d", field: { [U]: "A" } }, "알 수 없는 항목과 값은 버린다");
assert.deepEqual(cleanCond({ seen: "yesterday", tag: [] }), {}, "빈 항목과 모르는 기간은 조건이 아니다");
// 고객 목록과 같은 조회 키로 바뀐다
assert.deepEqual(condQuery(c), { sites: [U], tags: [U], contact: ["email"], sendMail: ["on", "off"], seen: "7d", src: ["widget"], fields: { [U]: "A" } });
assert.deepEqual(cleanIds([U, U, "nope", 3]), [U], "같은 고객은 한 번만, uuid 만");

// 1단계에서 저장한 audience(tag_ids, has_email)는 조건으로 바뀐다
assert.deepEqual(cleanAudience({ mode: "contacts", tag_ids: [U], has_email: true }), { mode: "contacts", cond: { tag: [U], contact: ["email"] }, out: [], add: [] });
assert.deepEqual(cleanAudience({ mode: "contacts", has_email: false }).cond, {});
assert.deepEqual(cleanAudience({ mode: "contacts", cond: { tag: [U] }, out: [U], add: ["bad"] }), { mode: "contacts", cond: { tag: [U] }, out: [U], add: [] }, "직접 뺌과 더함을 저장한다");
assert.deepEqual(cleanAudience({ mode: "manual", emails: [{ email: "A@x.co" }, { email: "a@x.co" }, { email: "bad" }] }).emails, [{ email: "a@x.co", name: "" }]);
// 받는 사람은 체크한 사람(pick)뿐이다. pick 이 있으면 out 과 add 는 저장하지 않고, 옛 값은 그대로 읽는다
const U2 = "1c1f3a52-7c1e-4d0a-9d6e-1a2b3c4d5e6f";
assert.deepEqual(cleanAudience({ mode: "contacts", cond: { tag: [U] }, pick: [U, U2, "bad", U], out: [U] }), { mode: "contacts", cond: { tag: [U] }, pick: [U, U2] }, "pick 은 중복과 잘못된 값을 버리고 out 은 버린다");
assert.deepEqual(cleanAudience({ mode: "contacts", pick: [] }).pick, [], "빈 pick 은 아무도 안 받는다(조건 전체가 아니다)");
const big = Array.from({ length: 6000 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
assert.equal(cleanAudience({ mode: "contacts", pick: big }).pick?.length, 6000, "28쪽 이상을 한 번에 체크해도 5000에서 잘리지 않는다");
const fin = await finalIds({} as never, { cond: { tag: [U] }, pick: [U2] });
assert.deepEqual(fin, { ids: [U2], matched: 1 }, "확정 받는 사람은 pick 그대로다(조건을 다시 펼치지 않는다)");
console.log("send-audience ok");

// 동의로 걸러내기(D12, D13): 계산 층은 동의 집합만 받으므로 DB 없이 시험한다
import { applyConsent, isNight, consentFilter } from "../src/lib/send-audience";
const S = (...a: string[]) => new Set(a);
const g = { marketing: S("a", "b", "c"), night: S("a"), privacy: S("a", "b") };
const all = ["a", "b", "c", "d"];
assert.deepEqual(applyConsent(all, g, { purpose: "ad", night: false, consentShown: false }), { ids: ["a", "b", "c"], excluded: { marketing: 1, night: 0, consent: 0 } }, "광고는 마케팅 동의가 없으면 뺀다");
assert.deepEqual(applyConsent(all, g, { purpose: "ad", night: true, consentShown: false }), { ids: ["a"], excluded: { marketing: 1, night: 2, consent: 0 } }, "야간 광고는 야간 동의도 필요하다");
assert.deepEqual(applyConsent(all, g, { purpose: "general", night: true, consentShown: true }), { ids: ["a", "b"], excluded: { marketing: 0, night: 0, consent: 2 } }, "동의 요청이 보이면 미동의자를 뺀다");
assert.deepEqual(applyConsent(all, g, { purpose: "general", night: false, consentShown: false }).ids, all, "동의 요청이 안 보이면 아무도 안 뺀다");
assert.equal(isNight(new Date("2026-12-14T12:00:00Z")), true, "21시 KST"); // 12:00Z = 21:00 KST
assert.equal(isNight(new Date("2026-12-14T11:59:00Z")), false);
assert.equal(isNight(new Date("2026-12-13T22:59:00Z")), true, "07:59 KST");
assert.equal(isNight(new Date("2026-12-13T23:00:00Z")), false, "08:00 KST");

// consents 가 없는 환경: send_pref 를 읽는다(가짜 db 로 같은 계산을 확인)
const fake = (tables: Record<string, unknown[] | { code: string }>) => ({ from: (t: string) => { const v = tables[t]; const q: any = { select: () => q, eq: () => q, in: () => q, then: (r: (x: unknown) => void) => r(Array.isArray(v) ? { data: v, error: null } : { data: null, error: v }) }; return q; } });

// DB 층: PostgREST 응답을 fetch 로 흉내 낸다. consents 가 있는 환경과 없는 환경(send_pref)을 모두 본다
process.env.SUPABASE_URL = "http://stub.local"; process.env.SUPABASE_SECRET_KEY = "k";
let env: "consents" | "legacy" = "consents";
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = (async (u: string | URL | Request) => {
  const p = new URL(String(u instanceof Request ? u.url : u)).pathname;
  if (p.endsWith("/consent_items")) return env === "legacy" ? json({ code: "PGRST205", message: "missing", details: null, hint: null }, 404)
    : json([{ id: "i-p", template_key: "privacy" }, { id: "i-m", template_key: "marketing_email" }, { id: "i-n", template_key: "night_ad" }]);
  if (p.endsWith("/consents")) return json([{ contact_id: "a", item_id: "i-m" }, { contact_id: "a", item_id: "i-n" }, { contact_id: "b", item_id: "i-m" }, { contact_id: "a", item_id: "i-p" }]);
  if (p.endsWith("/contacts")) return json([{ id: "a", send_mail_off_at: null }, { id: "b", send_mail_off_at: "2026-01-01T00:00:00Z" }, { id: "c", send_mail_off_at: null }]);
  return json([], 404);
}) as typeof fetch;
const day = new Date("2026-12-14T03:00:00Z"), night = new Date("2026-12-14T14:00:00Z");
const ids = ["a", "b", "c"];
const r1 = await consentFilter("w", ids, { purpose: "ad", at: day });
assert.deepEqual([r1.via, r1.ids, r1.excluded], ["consents", ["a", "b"], { marketing: 1, night: 0, consent: 0 }]);
const r2 = await consentFilter("w", ids, { purpose: "ad", at: night });
assert.deepEqual([r2.ids, r2.excluded], [["a"], { marketing: 1, night: 1, consent: 0 }]);
const r3 = await consentFilter("w", ids, { purpose: "general", at: day, consentShown: true });
assert.deepEqual([r3.ids, r3.excluded], [["a"], { marketing: 0, night: 0, consent: 2 }]);
env = "legacy";
const l1 = await consentFilter("w", ids, { purpose: "ad", at: day });
assert.deepEqual([l1.via, l1.ids, l1.excluded], ["send_pref", ["a", "c"], { marketing: 1, night: 0, consent: 0 }], "send_pref 로 끈 사람이 빠진다");
const l2 = await consentFilter("w", ids, { purpose: "ad", at: night });
assert.deepEqual([l2.ids, l2.excluded], [[], { marketing: 1, night: 2, consent: 0 }], "야간 동의 기록이 없으면 야간 광고는 모두 뺀다");
const l3 = await consentFilter("w", ids, { purpose: "general", at: day, consentShown: false });
assert.deepEqual(l3.ids, ids, "동의 요청이 안 보이면 아무도 안 뺀다");
console.log("send-audience consent ok");

// 본문 감지: 동의 요청과 홍보 낱말
import { hasConsentAsk, promoWord, type Block } from "../src/lib/send-blocks";
const p = (text: string, href?: string): Block => ({ type: "p", runs: [{ text, ...(href ? { href } : {}) }] });
assert.equal(hasConsentAsk([p("소식 메일을 계속 받으려면 동의해 주세요."), p("동의하기", "https://x.co/c")]), true, "동의를 청하는 말과 링크가 있으면 동의 요청이다");
assert.equal(hasConsentAsk([p("소식 메일을 계속 받으려면 동의해 주세요.")]), false, "링크가 없으면 동의 요청이 아니다");
assert.equal(hasConsentAsk([p("점검 안내예요.", "https://x.co/a")]), false);
assert.equal(promoWord("할인 코드 안내", []), "할인 코드");
assert.equal(promoWord("서비스 점검", [p("새벽 2시부터 30분 동안이에요.")]), null);
console.log("send-audience body ok");
