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
console.log("term-version ok");
