import assert from "node:assert/strict";
import { skipScreenDenied, skipScreenOf } from "../src/lib/brand";

const P = { plan: "partner" }, F = { plan: "free" };
// 대기 시간은 요금제가 정한다: Free 3초 화면, Partner 0초(바로 302)
assert.equal(skipScreenOf(F), false);
assert.equal(skipScreenOf(P), true);
assert.equal(skipScreenOf(null), false);
// 끄기는 Partner 만
assert.equal(skipScreenDenied(F, true), true);
assert.equal(skipScreenDenied(P, true), false);
assert.equal(skipScreenDenied(F, false), false);
assert.equal(skipScreenDenied(F, undefined), false);
console.log("skip-screen ok");
