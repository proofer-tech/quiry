// 로그인 콜백 출처와 콘솔 입구 경로 시험. 실행: npx -y tsx scripts/test-callback-origin.ts
import assert from "node:assert/strict";
process.env.PUBLIC_BASE_URL = "https://quiry.me";
const { callbackOrigin: o, enterPath: e } = await import("../src/lib/base-url");
assert.equal(o("quiry.me"), "https://quiry.me");
assert.equal(o("form.quiry.me"), "https://form.quiry.me");
assert.equal(o("link.quiry.me"), "https://link.quiry.me");
assert.equal(o("link.localhost:3000"), "http://link.localhost:3000");
assert.equal(o("localhost:3000"), "http://localhost:3000");
assert.equal(o("internal:3000", "link.quiry.me"), "https://link.quiry.me");
for (const bad of ["evil.com", "quiry.me.evil.com", "link.evil.com", "evilquiry.me", ""]) assert.equal(o(bad), "https://quiry.me", bad);
assert.equal(o("quiry.me", "evil.com"), "https://quiry.me");
assert.equal(e("quiry.me", "a"), "/console/a/inbox");
assert.equal(e("form.quiry.me", "a"), "/a");
assert.equal(e("link.quiry.me", "a"), "/a/links");
assert.equal(e(null, "a"), "/console/a/inbox");
console.log("test-callback-origin ok");
