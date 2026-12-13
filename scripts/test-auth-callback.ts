// 로그인 콜백 분기 시험. 실행: npx -y tsx scripts/test-auth-callback.ts
import assert from "node:assert/strict";
const { callbackPath } = await import("../src/lib/auth-callback");
const err = { name: "AuthApiError", message: "bad", status: 400 };
const sb = (o: { ex?: boolean; otp?: boolean; user?: boolean }) => ({ auth: {
  exchangeCodeForSession: async () => ({ error: o.ex ? null : err }),
  verifyOtp: async () => ({ error: o.otp ? null : err }),
  getUser: async () => ({ data: { user: o.user ? {} : null } }),
} });
const p = (q: string, o: Parameters<typeof sb>[0]) => callbackPath(new URL("https://quiry.me/auth/callback?" + q), sb(o));
const G = "/login?next=%2Fconsole%2Fa&e=google", X = "/login/expired?next=%2Fconsole%2Fa";
assert.equal(await p("code=c&next=/console/a", { ex: true }), "/console/a");
assert.equal(await p("code=c&next=/console/a", {}), G);
assert.equal(await p("code=c&next=/console/a", { user: true }), "/console/a"); // 이미 로그인
assert.equal(await p("error=access_denied&next=/console/a", {}), G);
assert.equal(await p("error=access_denied&next=/console/a", { user: true }), "/console/a");
assert.equal(await p("token_hash=h&type=magiclink&next=/console/a", { otp: true }), "/console/a");
assert.equal(await p("token_hash=h&type=magiclink&next=/console/a", {}), X);
assert.equal(await p("token_hash=h&type=magiclink&next=/console/a", { user: true }), "/console/a");
assert.equal(await p("next=/console/a", {}), X);
assert.equal(await p("code=c&next=//evil.com", {}), "/login?next=%2Fconsole&e=google");
console.log("ok");
