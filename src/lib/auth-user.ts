/** 인증 서버를 못 믿는 상태(429, 5xx, 네트워크). 로그아웃이 아니므로 /login 으로 보내지 않는다 */
export class AuthUnavailable extends Error { constructor(m = "auth unavailable") { super(m); this.name = "AuthUnavailable"; } }

type AuthErr = { name?: string; status?: number } | null | undefined;

/** getUser 의 error 가 로그아웃(세션 없음, 무효 토큰)인지. 429, 5xx, 재시도 가능한 네트워크 오류는 아니다 */
export function authErrorIsSignedOut(e: AuthErr): boolean {
  if (!e) return true;
  if (e.name === "AuthSessionMissingError") return true;
  return e.name !== "AuthRetryableFetchError" && (e.status === 400 || e.status === 401 || e.status === 403);
}

/** getUser 결과를 사용자 또는 null(로그아웃)로 줄인다. 일시 오류는 AuthUnavailable 을 던진다 */
export async function resolveUser<U extends { id: string; is_anonymous?: boolean }>(
  getUser: () => Promise<{ data: { user: U | null }; error?: AuthErr & { message?: string } | null }>,
  isDeleted: (id: string) => Promise<boolean>,
): Promise<U | null> {
  let r;
  try { r = await getUser(); } catch { throw new AuthUnavailable(); }
  if (r.error && !authErrorIsSignedOut(r.error)) throw new AuthUnavailable(r.error.message);
  const u = r.data.user;
  if (!u || u.is_anonymous) return null;
  return (await isDeleted(u.id)) ? null : u;
}

/** 라우트 핸들러용: 인증 서버 오류는 401 이 아닌 503 */
export function authGuard<A extends unknown[]>(fn: (...a: A) => Promise<Response>) {
  return async (...a: A): Promise<Response> => {
    try { return await fn(...a); } catch (e) {
      if (e instanceof AuthUnavailable) return Response.json({ error: "auth_unavailable" }, { status: 503, headers: { "Retry-After": "5" } });
      throw e;
    }
  };
}
