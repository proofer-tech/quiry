// 크레딧 읽기 helper 시험. 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-credits-data.ts
import { kstMonth, RATE_TABLE } from "../src/lib/credits-data";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const m = kstMonth("2026-12");
ok(m.from === "2026-11-30T15:00:00.000Z" && m.to === "2026-12-31T15:00:00.000Z", "12월 KST 경계는 UTC 전날 15:00");
ok(kstMonth("2026-13", Date.parse("2027-01-15T00:00:00Z")).ym === "2027-01", "잘못된 달은 이번 달로");
ok(kstMonth("2026-12").to === kstMonth("2027-01").from, "달 경계가 이어진다");
ok(kstMonth(undefined, Date.parse("2026-12-31T16:00:00Z")).ym === "2027-01", "UTC 12월 31일 16시는 KST 1월");
ok(RATE_TABLE.find((r) => r.meter === "lms")?.rate === 2250 && RATE_TABLE.find((r) => r.meter === "api")?.rate === null, "단가 표 값");
