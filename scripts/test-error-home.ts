// 오류 화면 링크 출처 시험. 실행: npx -y tsx scripts/test-error-home.ts
import assert from "node:assert/strict";
import { errorHome as h } from "../src/lib/base-url";
assert.deepEqual(h("https:", "form.quiry.me"), { origin: "https://quiry.me", chat: false });
assert.deepEqual(h("https:", "link.quiry.me"), { origin: "https://quiry.me", chat: false });
assert.deepEqual(h("http:", "chat.localhost:3000"), { origin: "http://localhost:3000", chat: true });
assert.deepEqual(h("http:", "lead.localhost:3000"), { origin: "http://localhost:3000", chat: false });
assert.equal(h("https:", "quiry.me"), null);
assert.equal(h("http:", "localhost:3000"), null);
console.log("test-error-home ok");
