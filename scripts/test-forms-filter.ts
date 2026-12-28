// 설문 응답 필터 시험. DB 없이 돈다. 실행: npx -y tsx scripts/test-forms-filter.ts
import assert from "node:assert/strict";
import { csvOf, filterParams, linkedId, matches, parseFilter, type FRow } from "../src/lib/forms-filter";

const row = (utm: string | string[], at: string, state = "open", linked = false, company = "", reply = "done"): FRow => ({ answers: { utm, company }, submitted_at: at, state, reply, linked });
const rows = [
  row("a", "2026-12-01T00:30:00+09:00"), row("b", "2026-12-03T10:00:00+09:00", "open", true, "브라이트랩", "need"),
  row("c", "2026-12-04T23:59:00+09:00", "closed"), row(["a", "c"], "2026-11-30T23:59:00+09:00"), row("", "2026-12-02T12:00:00+09:00", "open", false, "랩스"),
];
const run = (qs: string) => { const p = new URLSearchParams(qs); return rows.filter((r) => matches(r, parseFilter({ all: (k) => p.getAll(k), keys: () => [...p.keys()] }))).length; };

assert.equal(run(""), 5);
assert.equal(run("k.utm=a&k.utm=b"), 3, "값 둘 고르기: a, b, [a,c]");
assert.equal(run("k.utm="), 1, "비어 있음");
assert.equal(run("from=2026-12-01&to=2026-12-04"), 4, "KST 경계: 12-01 00:30 포함, 11-30 23:59 제외");
assert.equal(run("from=2026-12-04&to=2026-12-01"), 4, "뒤집힌 범위는 맞바꾼다");
assert.equal(run("st=snoozed,closed"), 1);
assert.equal(run("rp=need"), 1, "답장 필요");
assert.equal(run("rp=done"), 4, "답장함");
assert.equal(run("st=open&rp=need"), 1);
assert.equal(run("st=wait"), 5, "옛 값은 무시");
assert.equal(run("cu=linked"), 1);
assert.equal(run("cu=unverified"), 4);
assert.equal(run("t.company=inc:랩"), 2);
assert.equal(run("t.company=ninc:랩"), 3);
assert.equal(run("t.company=empty:"), 3);
assert.equal(run("t.company=inc:"), 5, "글이 빈 inc 는 무시");
assert.equal(run("st=bogus&from=x"), 5, "잘못된 값은 무시");
const f = parseFilter({ all: (k) => new URLSearchParams("k.utm=a&k.utm=b&t.company=eq:x:y").getAll(k), keys: () => ["k.utm", "k.utm", "t.company"] });
assert.equal(filterParams(f).toString(), "k.utm=a&k.utm=b&t.company=eq%3Ax%3Ay", "왕복");

// 가져온 응답(contact_verified false)도 고객이 있으면 이어진 응답이다. 고객이 없으면 가져온 것이어도 아니다
const resp = (id: string, contact_id: string | null, import_id: string | null, contact_verified = false) => ({ id, contact_id, import_id, contact_verified, answers: {}, submitted_at: "2026-12-01T03:00:00Z", state: "open", reply: "done" });
const mix = [resp("imp", "i", "f1"), resp("imp-none", null, "f1"), resp("unver", "u", null), resp("ver", "v", null, true)];
const ids = (cu: string) => mix.filter((r) => matches({ ...r, linked: !!linkedId(r) }, parseFilter({ all: (k) => (k === "cu" ? [cu] : []), keys: () => ["cu"] }))).map((r) => r.id);
assert.deepEqual(ids("linked"), ["imp", "ver"]);
assert.deepEqual(ids("unverified"), ["imp-none", "unver"]);
const names = new Map([["i", "가져온고객"], ["u", "미확인고객"], ["v", "확인고객"]]);
assert.deepEqual(csvOf([], mix, names).split("\r\n").slice(1, -1).map((l) => l.split(",").at(-1)), ["가져온고객", "", "", "확인고객"]);
console.log("ok");
