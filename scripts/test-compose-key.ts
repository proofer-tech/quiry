import assert from "node:assert/strict";
import { enterAction, isMulti } from "../src/lib/compose-key";

const k = (o: Partial<{ key: string; shift: boolean; ctrl: boolean; meta: boolean; composing: boolean }> = {}) => ({ key: "Enter", shift: false, ctrl: false, meta: false, composing: false, ...o });

assert.equal(enterAction(k(), false, false), "send", "한 줄 Enter 는 보내기");
assert.equal(enterAction(k({ shift: true }), false, false), null, "한 줄 Shift+Enter 는 줄바꿈");
assert.equal(enterAction(k(), true, false), null, "여러 줄 Enter 는 줄바꿈");
assert.equal(enterAction(k({ ctrl: true }), true, false), "send", "여러 줄 Ctrl+Enter 는 보내기");
assert.equal(enterAction(k({ meta: true }), true, false), "send", "여러 줄 Cmd+Enter 는 보내기");
assert.equal(enterAction(k(), false, true), null, "휴대폰 Enter 는 줄바꿈");
assert.equal(enterAction(k({ ctrl: true }), true, true), null, "휴대폰은 보내기 버튼으로만");
assert.equal(enterAction(k({ composing: true }), false, false), null, "한글 조합 중 Enter 는 무시");
assert.equal(enterAction(k({ key: "a" }), false, false), null);
assert.equal(isMulti("안녕", false), false);
assert.equal(isMulti("안녕\n하세요", false), true, "붙여넣은 줄바꿈도 여러 줄");
assert.equal(isMulti("", true), true, "크게 쓰기는 여러 줄 규칙");
console.log("ok");
