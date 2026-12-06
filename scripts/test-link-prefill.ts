// 랜딩에서 넘어온 주소 거르기 시험. 실행: npx -y tsx scripts/test-link-prefill.ts
import assert from "node:assert/strict";
import { linkPrefill as p } from "../src/lib/link-utm";
assert.equal(p("proofer.tech/pricing"), "https://proofer.tech/pricing");
assert.equal(p(" http://a.co/x?utm_source=Y "), "http://a.co/x?utm_source=Y");
assert.equal(p("https://a.co/?q=1#h"), "https://a.co/?q=1#h");
for (const bad of ["", "   ", "javascript:alert(1)", "data:text/html,x", "ftp://a.co", "notaurl", "https://nodot", undefined, null, 5, "https://a.co/" + "x".repeat(2000)]) assert.equal(p(bad), null, String(bad));
console.log("test-link-prefill ok");
