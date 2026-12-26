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
// 버전 표 "고지 없음" 노출: 시행일이 남았고 고지가 없을 때만
import { showNoNotice } from "../src/lib/term-notice-rule";
assert.equal(showNoNotice({ notified: false, effective_on: "2027-01-10" }, "2026-12-26"), true);
assert.equal(showNoNotice({ notified: true, effective_on: "2027-01-10" }, "2026-12-26"), false);
assert.equal(showNoNotice({ notified: false, effective_on: "2026-12-26" }, "2026-12-26"), false);
assert.equal(showNoNotice({ notified: false, effective_on: "2026-12-01" }, "2026-12-26"), false);
console.log("term-version ok");
