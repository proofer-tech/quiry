// 처리 결과 자동 통지 규칙 시험. 실행: npx -y tsx scripts/test-consent-result-notice.ts
import { DAY, dueEvents, bundleDue, RESULT_ITEM_KEYS, noticeCycleKey, noticeDueAt, noticeGate, noticeRecipientId } from "../src/lib/consent-result-notice";

const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const at = (s: string) => new Date(s);
const on = (extra: object = {}) => ({ term: { auto_notice: { on: true, by: "a", at: "2026-12-01T00:00:00Z" }, ...extra } });

// 보낼 시점
const e0 = at("2026-12-10T00:00:00Z");
ok(noticeDueAt(e0, "now").getTime() === e0.getTime(), "바로는 기록된 때");
ok(noticeDueAt(e0, "d7").getTime() === e0.getTime() + 7 * DAY, "7일 안은 7일 뒤");
const gNow = { when: "now" as const, since: at("2026-12-01T00:00:00Z") }, gD7 = { when: "d7" as const, since: gNow.since };
const ev = [{ id: 1, kind: "granted" as const, occurred_at: "2026-12-10T00:00:00Z" }, { id: 2, kind: "withdrawn" as const, occurred_at: "2026-12-12T00:00:00Z" }];
ok(dueEvents(ev, new Set(), gNow, at("2026-12-12T00:00:01Z")).map((e) => e.id).join() === "1,2", "바로: 둘 다 지금 보낸다");
ok(dueEvents(ev, new Set(), gD7, at("2026-12-16T00:00:00Z")).length === 0, "7일 안: 아직 아니다");
ok(dueEvents(ev, new Set(), gD7, at("2026-12-17T00:00:00Z")).map((e) => e.id).join() === "1", "7일 안: 7일이 지난 것만");
ok(dueEvents(ev, new Set(), gD7, at("2026-12-19T00:00:00Z")).map((e) => e.id).join() === "1,2", "7일 안: 시점이 되면 나간다");
// 중복과 범위
ok(dueEvents(ev, new Set([1]), gNow, at("2026-12-13T00:00:00Z")).map((e) => e.id).join() === "2", "이미 보낸 이벤트는 건너뛴다");
ok(dueEvents(ev, new Set(), { when: "now", since: at("2026-12-11T00:00:00Z") }, at("2026-12-13T00:00:00Z")).map((e) => e.id).join() === "2", "켜기 전 이벤트는 보내지 않는다");
ok(dueEvents(ev, new Set(), gNow, at("2027-02-01T00:00:00Z")).length === 0, "30일 넘게 지난 이벤트는 쏟아내지 않는다");
ok(noticeCycleKey(7) === "e7" && noticeRecipientId(7, "k") === noticeRecipientId(7, "k"), "같은 이벤트는 같은 기록 키와 받는 사람 id");
ok(/^[A-Za-z0-9]{16,24}$/.test(noticeRecipientId(7, "k")) && noticeRecipientId(7, "k") !== noticeRecipientId(8, "k") && noticeRecipientId(7, "k") !== noticeRecipientId(7, "k2"), "받는 사람 id 는 토큰 형식이고 비밀 없이는 짐작되지 않는다");
// 게이트
ok(noticeGate({ settings: on(), plan: "partner", sendEnabled: true })?.when === "now", "Partner, 켜짐, 발송 켜짐이면 보낸다");
ok(noticeGate({ settings: on({ result_when: "d7" }), plan: "partner", sendEnabled: true })?.when === "d7", "result_when d7 을 읽는다");
ok(noticeGate({ settings: { term: { auto_notice: { on: false, at: "2026-12-01T00:00:00Z" } } }, plan: "partner", sendEnabled: true }) === null, "auto_notice 꺼짐이면 안 보낸다");
ok(noticeGate({ settings: on(), plan: "free", sendEnabled: true }) === null, "Partner 가 아니면 안 보낸다");
ok(noticeGate({ settings: on(), plan: "partner", sendEnabled: false }) === null, "발송이 꺼져 있으면 안 보낸다");
ok(noticeGate({ settings: { term: { auto_notice: { on: true } } }, plan: "partner", sendEnabled: true }) === null, "켠 시각이 없으면 안 보낸다");

// 한 고객의 여러 항목은 한 통, 하루 1통 상한이 다른 항목의 통지를 빠뜨리지 않는다
ok(["marketing_email", "marketing_sms", "night_ad"].every((k) => RESULT_ITEM_KEYS.includes(k)), "통지 대상은 메일, 문자, 야간 광고 동의");
const E = (id: number, c: string, item: string, on = "2026-12-10T00:00:00Z") => ({ id, contact_id: c, item_id: item, kind: "granted" as const, occurred_at: on });
const ids = (b: { id: number }[][]) => b.map((x) => x.map((e) => e.id).join("+")).join();
const g = { when: "now" as const, since: at("2026-12-01T00:00:00Z") }, t1 = at("2026-12-10T01:00:00Z");
const three = [E(1, "a", "mail"), E(2, "a", "sms"), E(3, "a", "night")];
ok(ids(bundleDue(three, new Set(), g, t1, new Set())) === "1+2+3", "함께 동의한 세 항목은 한 통");
ok(ids(bundleDue([...three, E(4, "a", "sms")], new Set(), g, t1, new Set())) === "1+3+4", "항목마다 가장 새 이벤트만");
ok(ids(bundleDue(three, new Set([1]), g, t1, new Set())) === "2+3", "이미 보낸 이벤트는 다시 싣지 않고 다른 항목은 남는다");
ok(ids(bundleDue(three, new Set(), g, t1, new Set(["a"]))) === "", "24시간 안에 보낸 고객은 다음 날");
ok(ids(bundleDue(three, new Set(), g, at("2026-12-22T00:00:00Z"), new Set(["a"]))) === "1+2+3", "기한이 가까우면 상한을 보지 않는다");
const d7 = { when: "d7" as const, since: g.since };
ok(ids(bundleDue([E(1, "a", "mail"), E(2, "a", "sms", "2026-12-10T00:00:05Z")], new Set(), d7, at("2026-12-17T00:00:00Z"), new Set())) === "1+2", "7일 뒤 설정에서 하나가 때가 되면 남은 항목도 같이");

