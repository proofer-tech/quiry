// 고객 계정 규칙 시험(DB 불필요). 실행: npx -y tsx scripts/test-customer.ts
import assert from "node:assert/strict";
import { CODE_MAX_ATTEMPTS, CODE_TTL_MS, COOKIE, clearCookies, hashCode, hashToken, judgeCode, newCode, newToken, pickMergeable, readCookie, sessionCookies } from "../src/lib/customer-core";

const S = "s3cret", now = Date.now();
const row = (code: string, o: Partial<{ attempts: number; expires_at: string; consumed_at: string | null }> = {}) =>
  ({ code_hash: hashCode(code, S), attempts: 0, expires_at: new Date(now + CODE_TTL_MS).toISOString(), consumed_at: null, ...o });

// 코드 모양과 10분 유효
assert.match(newCode(), /^\d{6}$/); assert.equal(CODE_TTL_MS, 600_000);
assert.equal(judgeCode(row("123456"), "123456", S, now), "ok");
assert.equal(judgeCode(row("123456"), " 123456 ", S, now), "ok");
assert.equal(judgeCode(row("123456"), "000000", S, now), "code_mismatch");
assert.equal(judgeCode(row("123456", { expires_at: new Date(now - 1).toISOString() }), "123456", S, now), "code_expired");
assert.equal(judgeCode(row("123456", { consumed_at: new Date().toISOString() }), "123456", S, now), "code_expired");
assert.equal(judgeCode(null, "123456", S, now), "code_expired");
// 시도 횟수 제한: 5회를 넘으면 맞는 코드도 거절
assert.equal(judgeCode(row("123456", { attempts: CODE_MAX_ATTEMPTS }), "123456", S, now), "too_many_attempts");
assert.equal(judgeCode(row("123456", { attempts: CODE_MAX_ATTEMPTS - 1 }), "123456", S, now), "ok");
assert.throws(() => hashCode("1", ""), /link_secret_missing/);

// 쿠키: /c 와 /api/c 두 경로, HttpOnly. 지우기는 Max-Age=0
const tok = newToken();
const c = sessionCookies(tok, true);
assert.equal(c.length, 2); assert.ok(c[0].includes("Path=/c;") && c[1].includes("Path=/api/c;"));
assert.ok(c.every((x) => x.includes("HttpOnly") && x.includes("Secure") && x.startsWith(`${COOKIE}=${tok};`)));
assert.ok(clearCookies(false).every((x) => x.includes("Max-Age=0") && !x.includes("Secure")));
assert.equal(readCookie(`a=1; ${COOKIE}=${tok}; b=2`), tok); assert.equal(readCookie("a=1"), null); assert.equal(readCookie(`${COOKIE}=`), null);
assert.notEqual(hashToken(tok), tok); assert.equal(hashToken(tok), hashToken(tok));

// 합치기: 이 기기 연락처 중 연락처 이메일이 로그인 이메일과 같은 것만
const ids = [{ contact_id: "c1", kind: "email", value: "A@x.com" }, { contact_id: "c2", kind: "email", value: "b@x.com" }, { contact_id: "c3", kind: "phone", value: "a@x.com" }, { contact_id: "c9", kind: "email", value: "a@x.com" }];
assert.deepEqual(pickMergeable(["c1", "c2", "c3"], ids, "a@x.com"), ["c1"]); // c2 다른 이메일, c3 이메일 아님, c9 이 기기 것 아님
assert.deepEqual(pickMergeable(["c2"], ids, "a@x.com"), []);
console.log("customer: ok");
