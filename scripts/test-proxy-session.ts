// proxy 세션 갱신 시험: 어떤 요청이 갱신 대상인지, 갱신 쿠키가 요청 헤더와 응답에 실리는지, 429 에서 쿠키를 지우지 않는지 확인한다.
// 실행: npx -y tsx scripts/test-proxy-session.ts
import assert from "node:assert/strict";
import { NextRequest, NextResponse } from "next/server";
import { serverAuthClient, carryToRequest, carryToResponse, mergeCookieHeader, refreshSession, wantsSession } from "../src/lib/proxy-session";

process.env.SUPABASE_URL = "http://127.0.0.1:1";
process.env.SUPABASE_PUBLISHABLE_KEY = "k";
const C = "sb-abc-auth-token";
// 대상: 로그인 쿠키가 있고 로그인 화면, 콘솔, 콘솔 입구일 때만
assert.ok(wantsSession("/login", [C]));
assert.ok(wantsSession("/console", [C + ".0"]));
assert.ok(wantsSession("/console/ws/inbox", [C]));
assert.ok(wantsSession("/auth/enter", [C]));
// 제외: 쿠키 없음, 위젯, 설치 코드, 짧은 주소, 로그아웃, 콜백
assert.ok(!wantsSession("/console/ws", ["other"]));
for (const p of ["/w/a/b", "/c/a", "/w.js", "/core.js", "/m.js", "/m/x", "/abc123xyz", "/auth/logout", "/auth/callback", "/consolex"]) assert.ok(!wantsSession(p, [C]), p);
assert.equal(mergeCookieHeader("a=1; sb-abc-auth-token=old; b=2", [{ name: C, value: "new" }, { name: "b", value: "" }]), "a=1; sb-abc-auth-token=new");

const mk = (path: string, cookie = `${C}=old`, host = "quiry.me") => new NextRequest(`https://${host}${path}`, { headers: { cookie, host } });
(async () => {
  // 쿠키 없는 요청은 갱신 함수를 부르지 않는다
  let called = 0;
  assert.equal(await refreshSession(mk("/console/x", "a=1"), async () => { called++; }), null);
  assert.equal(await refreshSession(mk("/w/a/b"), async () => { called++; }), null);
  assert.equal(called, 0);
  // 갱신으로 쿠키가 바뀌면 상위 도메인 옵션과 함께 요청 헤더와 응답 양쪽에 실린다
  const fake = (sb: any) => sb.auth.getClaims();
  const req = mk("/console/x");
  const carry = await refreshSession(req, async () => { called++; });
  assert.equal(called, 1);
  assert.equal(carry, null); // setAll 이 불리지 않으면 실을 것이 없다
  const manual = { cookies: [{ name: C, value: "new", options: { domain: ".quiry.me", path: "/" } }], headers: { "Cache-Control": "no-store" } };
  const h = new Headers(req.headers);
  carryToRequest(h, manual);
  assert.match(h.get("cookie")!, /sb-abc-auth-token=new/);
  for (const res of [NextResponse.next(), NextResponse.redirect("https://quiry.me/x", 301), NextResponse.rewrite("https://quiry.me/y")]) {
    carryToResponse(res, manual);
    assert.match(res.headers.get("set-cookie")!, /sb-abc-auth-token=new.*Domain=\.quiry\.me/i);
    assert.equal(res.headers.get("cache-control"), "no-store");
  }
  // 오류(429, 네트워크)는 삼키고 쿠키를 건드리지 않는다
  assert.equal(await refreshSession(mk("/console/x"), async () => { throw new Error("429"); }), null);
  void fake;
  // 실제 클라이언트 + 가짜 인증 서버: 만료 쿠키로 refresh 가 429, 5xx 면 쿠키를 지우지 않고(null), 400 invalid_grant 면 지운다
  const jwt = (exp: number) => `h.${Buffer.from(JSON.stringify({ sub: "u", exp, aud: "authenticated", role: "authenticated" })).toString("base64url")}.s`;
  const session = { access_token: jwt(1), refresh_token: "r", expires_at: 1, expires_in: 3600, token_type: "bearer", user: { id: "u", aud: "authenticated" } };
  const expired = `sb-127-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  const realFetch = globalThis.fetch;
  const server = (status: number, body: object) => { globalThis.fetch = (async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })) as typeof fetch; };
  try {
    server(429, { code: 429, error_code: "over_request_rate_limit", msg: "Request rate limit reached" });
    assert.equal(await refreshSession(mk("/console/x", expired)), null, "429 는 쿠키를 지우지 않는다");
    server(503, { msg: "down" });
    assert.equal(await refreshSession(mk("/console/x", expired)), null, "503 은 쿠키를 지우지 않는다");
    server(400, { code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token: Refresh Token Not Found" });
    const bad = await refreshSession(mk("/console/x", expired));
    assert.ok(bad && bad.cookies.length > 0 && bad.cookies.every((c) => !c.value), "무효 refresh token 은 쿠키를 지운다");
    // 서버 컴포넌트, 서버 액션, 라우트 핸들러용 클라이언트: getUser 가 429, 5xx 면 빈 쿠키를 쓰지 않고, 400 invalid_grant 면 지운다
    const sets: [string, string][] = [];
    const store = { getAll: () => [{ name: "sb-127-auth-token", value: expired.split("=").slice(1).join("=") }], set: (n: string, v: string) => { sets.push([n, v]); } };
    const gu = async (status: number, body: object) => { server(status, body); sets.length = 0; const r = await serverAuthClient(store).auth.getUser(); return r.error; };
    await gu(429, { code: 429, error_code: "over_request_rate_limit", msg: "Request rate limit reached" });
    assert.deepEqual(sets, [], "429 는 쿠키를 쓰지 않는다");
    await gu(503, { msg: "down" });
    assert.deepEqual(sets, [], "503 은 쿠키를 쓰지 않는다");
    await gu(400, { code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token: Refresh Token Not Found" });
    assert.ok(sets.length > 0 && sets.every(([, v]) => !v), "무효 refresh token 은 쿠키를 지운다");
    // 세션 없음(쿠키 없음)은 쓸 것이 없고 오류만 돌려준다
    const none = serverAuthClient({ getAll: () => [], set: () => { throw new Error("no write"); } });
    assert.equal((await none.auth.getUser()).error?.name, "AuthSessionMissingError");
    // 로그아웃은 getUser 밖이라 그대로 쓴다
    const live = { ...session, access_token: jwt(Math.floor(Date.now() / 1000) + 3600), expires_at: Math.floor(Date.now() / 1000) + 3600 };
    const liveStore = { ...store, getAll: () => [{ name: "sb-127-auth-token", value: `base64-${Buffer.from(JSON.stringify(live)).toString("base64url")}` }] };
    globalThis.fetch = (async () => new Response(null, { status: 204 })) as typeof fetch; sets.length = 0; await serverAuthClient(liveStore).auth.signOut();
    assert.ok(sets.length > 0 && sets.every(([, v]) => !v), "signOut 은 쿠키를 지운다");
  } finally { globalThis.fetch = realFetch; }
  console.log("proxy-session ok");
})();
