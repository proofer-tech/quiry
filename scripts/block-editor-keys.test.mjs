// 실행: npx -y tsx scripts/block-editor-keys.test.mjs
import assert from "node:assert/strict";
import { splitText, mergeText, joinRuns, runsUnits } from "../src/lib/send-blocks.ts";

const B = { text: "굵게", b: true }, V = { text: "", v: true }, L = { text: "링크", href: "https://a.com" };
const p = (id, runs, type = "p") => ({ id, type, runs });

// 중간 쪼개기: 앞은 원래 종류(제목)와 서식, 뒤는 본문. 커서는 뒤 블록 맨 앞
let r = splitText([p("a", [], "h1"), p("x", [{ text: "ab" }, B, V, L], "h1")], "x", [{ text: "ab" }, { text: "굵", b: true }], [{ text: "게", b: true }, V, L], ["n1", "n2"]);
assert.deepEqual(r.blocks.map((b) => [b.id, b.type]), [["a", "h1"], ["n1", "h1"], ["n2", "p"]]);
assert.deepEqual(r.blocks[2].runs, [{ text: "게", b: true }, V, L]);
assert.deepEqual([r.focus, r.at], ["n2", "start"]);
// 끝: 현재는 그대로, 아래 빈 본문. 맨 앞: 위에 빈 본문, 현재 블록 id 와 내용 그대로
r = splitText([p("x", [{ text: "ab" }], "h2")], "x", [{ text: "ab" }], [], ["n1", "n2"]);
assert.deepEqual(r.blocks.map((b) => [b.id, b.type, b.runs.length]), [["x", "h2", 1], ["n2", "p", 0]]);
assert.equal(r.at, "end");
r = splitText([p("x", [{ text: "ab" }], "quote")], "x", [], [{ text: "ab" }], ["n1", "n2"]);
assert.deepEqual(r.blocks.map((b) => [b.id, b.type, b.runs.length]), [["n2", "p", 0], ["x", "quote", 1]]);
assert.deepEqual([r.focus, r.at], ["x", "start"]);
// 치환자 칩이 맨 앞에 있어도 뒤쪽으로 취급(앞이 비지 않음)
r = splitText([p("x", [V, { text: "z" }])], "x", [V], [{ text: "z" }], ["n1", "n2"]);
assert.deepEqual(r.blocks.map((b) => b.runs.length), [1, 1]);
// 텍스트가 아니면 null
assert.equal(splitText([{ id: "i", type: "hr" }], "i", [], [], ["a", "b"]), null);

// Backspace 합치기: 앞 블록 종류 유지, 경계 위치는 앞 글 길이(치환자 1칸), 서식 유지, 같은 서식은 한 조각으로
r = mergeText([p("a", [{ text: "ab" }, V], "h1"), p("b", [{ text: "cd" }, B])], "b", -1, "m");
assert.deepEqual(r.blocks.map((b) => [b.id, b.type]), [["m", "h1"]]);
assert.deepEqual(r.blocks[0].runs, [{ text: "ab" }, V, { text: "cd" }, B]);
assert.equal(r.at, 3); assert.equal(runsUnits(r.blocks[0].runs), 3 + 2 + 2);
r = mergeText([p("a", [{ text: "ab" }]), p("b", [{ text: "cd" }])], "b", -1, "m");
assert.deepEqual(r.blocks[0].runs, [{ text: "abcd" }]); assert.equal(r.at, 2);
// 이미지 앞이면 합치지 않음
assert.equal(mergeText([{ id: "i", type: "hr" }, p("b", [{ text: "c" }])], "b", -1, "m"), null);
// Delete: 뒤 블록을 붙이고 뒤 블록 삭제, 현재 종류 유지. 뒤가 텍스트 아니면 null
r = mergeText([p("a", [{ text: "ab" }], "h2"), p("b", [L], "quote"), p("c", [])], "a", 1, "m");
assert.deepEqual(r.blocks.map((b) => [b.id, b.type]), [["m", "h2"], ["c", "p"]]);
assert.deepEqual(r.blocks[0].runs, [{ text: "ab" }, L]); assert.equal(r.at, 2);
assert.equal(mergeText([p("a", [{ text: "ab" }]), { id: "i", type: "btn", label: "x", url: "u" }], "a", 1, "m"), null);
assert.deepEqual(joinRuns([B], [B]), [{ text: "굵게굵게", b: true }]);
console.log("ok");
