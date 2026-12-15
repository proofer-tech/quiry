// 그룹 발송 묶음 기간 키 시험: result 는 ISO 주, reconfirm 은 월, change 는 배포 id. 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-send-group.ts
import { readFileSync } from "node:fs";
import { groupKey } from "../src/lib/send-data";

const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const at = (s: string) => new Date(s);
ok(groupKey("result", at("2026-12-16T01:00:00+09:00")) === "2026-W51", "2026-12-16 은 W51");
ok(groupKey("result", at("2026-12-13T23:59:00+09:00")) === "2026-W50" && groupKey("result", at("2026-12-14T00:00:00+09:00")) === "2026-W51", "월요일 0시(한국 시각)에 주가 바뀐다");
ok(groupKey("result", at("2026-12-13T15:00:00Z")) === "2026-W51", "UTC 일요일 15시는 한국 월요일이다");
ok(groupKey("result", at("2027-01-01T12:00:00+09:00")) === "2026-W53", "연말 주는 ISO 연도를 따른다");
ok(groupKey("reconfirm", at("2026-12-31T23:30:00+09:00")) === "2026-12" && groupKey("reconfirm", at("2026-12-31T15:00:00Z")) === "2027-01", "재확인은 한국 시각 기준 월");
ok(groupKey("change", new Date(), " dep-1 ") === "dep-1", "변경 알림은 배포 id 그대로");
try { groupKey("change", new Date()); ok(false, "배포 id 없는 변경 알림은 거절"); } catch { ok(true, "배포 id 없는 변경 알림은 거절"); }
const src = readFileSync("src/lib/send-data.ts", "utf8");
ok(/renderFor\(ws, mailOf\(sr, r\)/.test(src) && /fillSubject\(withPurpose\(mailOf\(sr, r\)\.subject/.test(src), "큐 소비자(dispatchSend)가 받는 사람별 제목과 본문을 쓴다");
