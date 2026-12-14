import assert from "node:assert/strict";
import { readTerm, applyTerm, termShowsBrand } from "../src/lib/term-settings";

const now = new Date("2026-12-14T10:00:00Z");
// 기본: quiry 표시 켜짐, 자동 통지 꺼짐
for (const plan of ["free", "partner"]) { const t = readTerm({}, plan); assert.equal(t.showQuiry, true); assert.equal(t.autoNotice.on, false); }
// Free: 표시 끄기와 스위치 켜기 거절, 끄기 방향은 통과
assert.deepEqual(applyTerm({}, "free", { showQuiry: false }, "a1", now), { ok: false, code: "partner_only" });
assert.deepEqual(applyTerm({}, "free", { autoNotice: true }, "a1", now), { ok: false, code: "partner_only" });
assert.deepEqual(applyTerm({}, "free", { reconfirm: true }, "a1", now), { ok: false, code: "partner_only" });
assert.equal(applyTerm({}, "free", { autoNotice: false, showQuiry: true }, "a1", now).ok, true);
// Partner: 켠 사람과 시각이 남는다
const r = applyTerm({}, "partner", { autoNotice: true, showQuiry: false }, "a1", now);
assert.ok(r.ok);
const s = { term: r.ok ? r.term : {} };
const t = readTerm(s, "partner");
assert.deepEqual(t.autoNotice, { on: true, by: "a1", at: "2026-12-14T10:00:00.000Z" });
assert.equal(t.showQuiry, false); assert.equal(termShowsBrand(s, "partner"), false);
// 같은 값으로 다시 저장해도 기록은 그대로
const r2 = applyTerm(s, "partner", { autoNotice: true }, "a2", new Date("2027-01-01"));
assert.ok(r2.ok && readTerm({ term: r2.ok ? r2.term : {} }, "partner").autoNotice.by === "a1");
// Free 로 내려가면 저장값이 있어도 표시 켜짐, 통지 꺼짐. 다시 올라오면 값이 남아 있다
const down = readTerm(s, "free");
assert.equal(down.showQuiry, true); assert.equal(down.autoNotice.on, false); assert.equal(termShowsBrand(s, "free"), true);
assert.equal(readTerm(s, "partner").autoNotice.on, true);
// 끄면 끈 사람과 시각이 남는다
const off = applyTerm(s, "partner", { autoNotice: false }, "a3", now);
assert.ok(off.ok && readTerm({ term: off.ok ? off.term : {} }, "partner").autoNotice.by === "a3");
console.log("term-settings ok");

// 안내 메일 보내는 때(D27): Free 는 거절, Partner 는 허용된 값만
import { readNotice, applyNotice } from "../src/lib/term-settings";
assert.deepEqual(readNotice({}), { result: "now", reconfirm: 30 });
assert.deepEqual(applyNotice({}, "free", { reconfirm: 14 }), { ok: false, code: "partner_only" });
assert.deepEqual(applyNotice({}, "partner", { reconfirm: 7 }), { ok: false, code: "invalid" });
assert.deepEqual(applyNotice({}, "partner", { result: "later" }), { ok: false, code: "invalid" });
const n = applyNotice({ term: { show_quiry: false } }, "partner", { result: "d7", reconfirm: 14 });
assert.ok(n.ok && n.term.show_quiry === false);
assert.deepEqual(readNotice({ term: n.ok ? n.term : {} }), { result: "d7", reconfirm: 14 });
console.log("term-notice ok");
