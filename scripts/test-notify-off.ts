// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-notify-off.ts
// 답변 알림 끄기: 끄기 주소와 경로 이름(DB 없이 확인하는 부분)
import assert from "node:assert/strict";
import { OFF_CODE_RE, offUrl, offVia } from "../src/lib/notify/off.ts";
import { openLink } from "../src/lib/notify/contact.ts";

assert.equal(offVia("email"), "mail_link");
assert.equal(offVia("sms"), "sms_link");
assert.ok(OFF_CODE_RE.test("7kq2xy"));
assert.ok(!OFF_CODE_RE.test("7KQ2XY") && !OFF_CODE_RE.test("7kq2x") && !OFF_CODE_RE.test("7kq2xyz"));
assert.match(offUrl("7kq2xy"), /\/n\/7kq2xy$/);
// 끄기 링크로 들어온 열쇠는 "off~" 로 시작하고 사이트(설치됨)나 quiry.me/c 주소에 그대로 실린다
const u = new URL(openLink({ pageUrl: "https://example.com/apply", installed: true, convId: "c1", key: "off~abc" }));
assert.equal(u.searchParams.get("quiry_open"), "c1");
assert.equal(u.searchParams.get("quiry_key"), "off~abc");
const f = new URL(openLink({ pageUrl: null, installed: false, slug: "pofol", convId: "c1", key: "off~abc" }));
assert.equal(f.pathname, "/c/pofol/c1");
assert.equal(f.searchParams.get("quiry_key"), "off~abc");
console.log("ok");
