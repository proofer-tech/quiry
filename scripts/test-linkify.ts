// 말풍선 링크 변환 시험. 실행: npx -y tsx scripts/test-linkify.ts
import assert from "node:assert/strict";
import { splitLinks } from "../src/lib/linkify";

const links = (s: string) => splitLinks(s).filter((p) => p.href).map((p) => p.href);
assert.deepEqual(links("https://example.com/a?b=1"), ["https://example.com/a?b=1"]);
assert.deepEqual(links("https://hena-planning-archive.vercel.app/ 기획산출물"), ["https://hena-planning-archive.vercel.app/"]);
assert.deepEqual(links("https://hena-planning-archive.vercel.app/를 보세요"), ["https://hena-planning-archive.vercel.app/"]);
assert.deepEqual(links("보세요 https://a.com/x."), ["https://a.com/x"]);
assert.deepEqual(links("(https://a.com/x), 그리고 http://b.io!"), ["https://a.com/x", "http://b.io"]);
assert.deepEqual(links("https://en.wikipedia.org/wiki/A_(b)"), ["https://en.wikipedia.org/wiki/A_(b)"]);
assert.deepEqual(links("javascript:alert(1) ftp://a.com data:text/html,x"), []);
assert.deepEqual(links("https:// https://"), []);
// 줄바꿈과 공백은 그대로 이어 붙으면 원문과 같아야 한다
const src = "a\n\n  https://a.com/x  \nb";
assert.equal(splitLinks(src).map((p) => p.text).join(""), src);
console.log("linkify ok");
