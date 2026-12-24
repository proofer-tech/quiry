// 콘솔 로그인 판정: 세션 없음, 429, 탈퇴 예약, 정상(7daa534a)
import assert from "node:assert/strict";
import { AuthUnavailable, resolveUser } from "../src/lib/auth-user";

const u = { id: "u1", is_anonymous: false };
const no = async () => false;
(async () => {
  assert.equal(await resolveUser(async () => ({ data: { user: null }, error: { name: "AuthSessionMissingError", status: 400 } }), no), null, "세션 없음");
  assert.equal(await resolveUser(async () => ({ data: { user: null }, error: { name: "AuthApiError", status: 401 } }), no), null, "무효 토큰");
  for (const st of [429, 500, 503]) await assert.rejects(resolveUser(async () => ({ data: { user: null }, error: { name: "AuthApiError", status: st } }), no), AuthUnavailable, `${st}`);
  await assert.rejects(resolveUser(async () => ({ data: { user: null }, error: { name: "AuthRetryableFetchError", status: 0 } }), no), AuthUnavailable, "네트워크");
  await assert.rejects(resolveUser(async () => { throw new Error("fetch failed"); }, no), AuthUnavailable, "throw");
  assert.equal(await resolveUser(async () => ({ data: { user: u } }), async () => true), null, "탈퇴 예약");
  assert.equal(await resolveUser(async () => ({ data: { user: { id: "a", is_anonymous: true } } }), no), null, "익명");
  assert.equal(await resolveUser(async () => ({ data: { user: u } }), no), u, "정상");
  console.log("ok");
})();
