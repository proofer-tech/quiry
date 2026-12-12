// 답장 메일, 문자 보기 링크 규칙 시험. 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-open-link.ts
import assert from "node:assert/strict";
process.env.PUBLIC_BASE_URL = "https://quiry.me";
const { openLink } = await import("../src/lib/notify/contact");
const conv = "11111111-1111-1111-1111-111111111111", key = "K";
const base = { convId: conv, key, slug: "acme", fallbackOrigin: "https://shop.example" };
const u = (s: string) => new URL(s);

// 1) 설치 확인된 page_url: 그 페이지에 quiry_open, quiry_key
let r = u(openLink({ ...base, pageUrl: "https://shop.example/p?a=1#v=zz", installed: true }));
assert.equal(r.origin + r.pathname, "https://shop.example/p"); assert.equal(r.searchParams.get("quiry_open"), conv); assert.equal(r.searchParams.get("quiry_key"), key); assert.equal(r.hash, ""); assert.equal(r.searchParams.get("a"), "1");
// 2) page_url 없음: 설치 확인이면 allowed_origins 첫 주소, 아니면 고객용 대화 화면
r = u(openLink({ ...base, pageUrl: null, installed: true })); assert.equal(r.origin, "https://shop.example"); assert.equal(r.searchParams.get("quiry_open"), conv);
r = u(openLink({ ...base, pageUrl: null, installed: false })); assert.equal(r.origin + r.pathname, `https://chat.quiry.me/c/acme/${conv}`); assert.equal(r.searchParams.get("quiry_key"), key);
// 3) form 호스트 page_url: 설치 확인이어도 고객용 대화 화면
r = u(openLink({ ...base, pageUrl: "https://form.quiry.me/acme/s/x#v=1", installed: true })); assert.equal(r.origin + r.pathname, `https://chat.quiry.me/c/acme/${conv}`); assert.equal(r.hash, "");
// 4) 설치 미확인 page_url
r = u(openLink({ ...base, pageUrl: "https://shop.example/p", installed: false })); assert.equal(r.origin + r.pathname, `https://chat.quiry.me/c/acme/${conv}`); assert.equal(r.searchParams.get("quiry_open"), null);
console.log("test-open-link ok");
