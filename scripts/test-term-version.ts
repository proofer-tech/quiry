import assert from "node:assert/strict";
import { nextVersion, versionName } from "../src/lib/term-version";

assert.equal(versionName("2026-12-14", 1), "20261214-1");
assert.deepEqual(nextVersion("2026-12-14", []), { seq: 1, version: "20261214-1" });
// 같은 시행일에 두 번째 배포는 -2, 세 번째는 -3
assert.equal(nextVersion("2026-12-14", ["20261214-1"]).version, "20261214-2");
assert.equal(nextVersion("2026-12-14", ["20261214-1", "20261214-2"]).version, "20261214-3");
// 다른 시행일의 버전은 세지 않고, 10 이상도 숫자로 비교한다
assert.equal(nextVersion("2026-12-15", ["20261214-1", "20261214-2"]).version, "20261215-1");
assert.equal(nextVersion("2026-12-14", ["20261214-9", "20261214-10"]).version, "20261214-11");
// 버전 표 "고지 없음" 노출: 시행일이 남았고 고지가 없고 대체되지 않았을 때만
import { showNoNotice, supersededBy } from "../src/lib/term-notice-rule";
const ver = (version: string, effective_on: string, published_at: string, notified = false) => ({ version, effective_on, published_at, notified });
const one = (notified: boolean, on: string) => { const v = ver("v", on, "2026-12-01T00:00:00+00:00", notified); return showNoNotice(v, "2026-12-26", [v]); };
assert.equal(one(false, "2027-01-10"), true);
assert.equal(one(true, "2027-01-10"), false);
assert.equal(one(false, "2026-12-26"), false);
assert.equal(one(false, "2026-12-01"), false);
// 같은 시행일 두 판: 옛 판만 대체된다. 시행일이 다른 판은 나중에 게시한 판이 있어도 그대로다
const old = ver("20270131-1", "2027-01-31", "2026-12-20T00:00:00+00:00"), neu = ver("20270131-2", "2027-01-31", "2026-12-21T00:00:00.5+00:00"), other = ver("20261228-1", "2026-12-28", "2026-12-19T00:00:00+00:00");
const all = [neu, old, other];
assert.equal(supersededBy(old, all)?.version, "20270131-2");
assert.equal(supersededBy(neu, all), null);
assert.equal(supersededBy(other, all), null);
assert.deepEqual(all.map((v) => showNoNotice(v, "2026-12-26", all)), [true, false, true]);
console.log("term-version ok");
