import assert from "node:assert/strict";
import { pickEdition, type LegalText } from "../src/lib/legal-edition";

const mk = (effective_on: string, seq: number, posted_on: string | null, pub = "2026-12-01T00:00:00Z"): LegalText => ({ id: effective_on + seq, effective_on, seq, version: `${effective_on}-${seq}`, body: "b", published_at: pub, posted_on });
const T = [mk("2026-11-30", 1, "2026-11-29"), mk("2026-12-08", 1, "2026-12-01"), mk("2026-12-09", 1, "2026-12-02"), mk("2026-12-14", 1, null, "2026-12-13T16:00:00Z")];
const v = pickEdition(T, "2026-12-10");
assert.equal(v.shown?.text.version, "2026-12-09-1"); // 현재: 시행일이 오늘 이전인 마지막
assert.deepEqual(v.list.map((e) => e.state), ["upcoming", "current", "past", "past"]);
assert.equal(v.list[0].date, "2026-12-14"); // posted_on 없으면 배포일(한국 날짜)
assert.equal(v.inForce, true);
// ?v= 는 버전 이름과 게시일 둘 다 받는다
assert.equal(pickEdition(T, "2026-12-10", "2026-12-02").shown?.text.version, "2026-12-09-1");
assert.equal(pickEdition(T, "2026-12-10", "2026-12-09-1").shown?.text.version, "2026-12-09-1");
assert.equal(pickEdition(T, "2026-12-10", "2026-12-01").shown?.text.version, "2026-12-08-1");
assert.equal(pickEdition(T, "2026-12-10", "nope").shown, null);
// 시행 중인 판이 없으면 초안: 가장 빠른 예정 판을 보인다
const d = pickEdition([mk("2027-01-01", 1, null), mk("2027-02-01", 1, null)], "2026-12-10");
assert.equal(d.inForce, false);
assert.equal(d.shown?.text.version, "2027-01-01-1");
// 미배포는 안 보인다
assert.equal(pickEdition([mk("2026-01-01", 1, null, null as unknown as string)], "2026-12-10").shown, null);
console.log("ok");
