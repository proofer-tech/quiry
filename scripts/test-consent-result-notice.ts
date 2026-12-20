// 처리 결과 자동 통지 규칙 시험. 실행: npx -y tsx scripts/test-consent-result-notice.ts
import { DAY, dueEvents, oneDaily, noticeCycleKey, noticeDueAt, noticeGate, noticeRecipientId } from "../src/lib/consent-result-notice";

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

// 같은 연락처 하루 1통
const E = (id: number, c: string) => ({ id, contact_id: c, kind: "granted" as const, occurred_at: "2026-12-10T00:00:00Z" });
const all = [E(1, "a"), E(2, "a"), E(3, "b"), E(4, "c")];
ok(oneDaily(all, all, new Set()).map((e) => e.id).join() === "2,3,4", "한 연락처의 이벤트 둘은 최근 것 하나만");
ok(oneDaily(all, all, new Set(["a"])).map((e) => e.id).join() === "3,4", "24시간 안에 보낸 연락처는 오늘 건너뛴다");
ok(oneDaily([E(1, "a")], [E(1, "a"), E(2, "a")], new Set()).length === 0, "더 새 이벤트가 있는 옛 이벤트는 보내지 않는다");
