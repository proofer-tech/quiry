// 설치 코드 새 형식 시험. 실행: npx -y tsx scripts/test-install-code.ts
import assert from "node:assert/strict";
const { installCode } = await import("../src/lib/install-code");
assert.equal(installCode("my-team", "my-site"), '<script src="https://quiry.me/core.js" data-workspace="my-team" data-modules="chat" data-widget="my-site" async></script>');
assert.ok(installCode("a", "b", ["chat", "form"]).includes('data-modules="chat,form"'));
assert.ok(!installCode("a", "b").includes("w.js"));
console.log("ok install-code");
