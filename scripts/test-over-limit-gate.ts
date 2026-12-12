// 연락처 1,000명 초과 잠금: 콘솔 진입은 막히고 잠금 안내, 내보내기, 연락처 지우기 경로만 열린다. Free 1개 남기기 잠금은 allowLocked 경로만 열린다.
// 실행: npx -y tsx --conditions=react-server scripts/test-over-limit-gate.ts
import assert from "node:assert/strict";
const { lockBlocks } = await import("../src/lib/lock-gate");
const T = "2026-12-13T00:00:00Z";
const ws = (o: object) => ({ locked_at: null as string | null, contact_locked_at: null as string | null, ...o });
const page = {}, shell = { allowLocked: true, allowOverLimit: true }, formPage = { allowLocked: true };
assert.equal(lockBlocks(ws({}), page), false, "안 잠긴 워크스페이스는 어디나 열림");
const w = ws({ contact_locked_at: T });
assert.equal(lockBlocks(w, page), true, "초과: 일반 화면 막힘");
assert.equal(w.locked_at, T, "초과: locked_at 에 합쳐 쓰기 경로가 막힘");
assert.equal(lockBlocks(ws({ contact_locked_at: T }), formPage), true, "초과: 폼, 링크, 센드 화면도 막힘");
assert.equal(lockBlocks(ws({ contact_locked_at: T }), shell), false, "초과: 잠금 안내, 내보내기, 연락처 지우기 경로는 열림");
assert.equal(lockBlocks(ws({ contact_locked_at: T }), { allowOverLimit: true }), false);
assert.equal(lockBlocks(ws({ locked_at: T }), formPage), false, "Free 1개 남기기 잠금은 기존 규칙 그대로");
assert.equal(lockBlocks(ws({ locked_at: T }), { allowOverLimit: true }), true);
console.log("ok");
