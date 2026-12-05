import assert from "node:assert/strict";
import { skipScreenDenied, skipScreenOf } from "../src/lib/brand";

const P = { plan: "partner" }, F = { plan: "free" };
// 이동 화면은 기본 켜짐: Partner 이면서 링크가 껐을 때만 바로 간다
assert.equal(skipScreenOf(F, { skip_screen: false }), false);
assert.equal(skipScreenOf(P, { skip_screen: false }), false);
assert.equal(skipScreenOf(P, {}), false);
assert.equal(skipScreenOf(P, { skip_screen: true }), true);
// Partner 에서 내려가면 저장값이 true 여도 화면을 거친다
assert.equal(skipScreenOf(F, { skip_screen: true }), false);
assert.equal(skipScreenOf(null, { skip_screen: true }), false);
// 끄기는 Partner 만
assert.equal(skipScreenDenied(F, true), true);
assert.equal(skipScreenDenied(P, true), false);
assert.equal(skipScreenDenied(F, false), false);
assert.equal(skipScreenDenied(F, undefined), false);
console.log("skip-screen ok");
