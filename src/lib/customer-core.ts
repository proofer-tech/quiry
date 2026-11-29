// 고객 계정의 순수 규칙(DB 없음). 서버 모듈 customer.ts 와 시험 scripts/test-customer.ts 가 같이 쓴다.
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export const CODE_TTL_MS = 10 * 60 * 1000;
export const CODE_MAX_ATTEMPTS = 5;
export const CODES_PER_HOUR = 5;
export const SESSION_DAYS = 30;
export const COOKIE = "q_cs";
// 쿠키는 /c/ 화면과 API 두 경로에만 실린다(콘솔 같은 다른 경로에는 가지 않는다)
export const COOKIE_PATHS = ["/c", "/api/c"] as const;

export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");
export const newToken = () => randomBytes(32).toString("base64url");
export const hashToken = (tok: string) => createHash("sha256").update(tok).digest("hex");
// 6자리 코드는 salt 없는 해시면 유출 시 바로 역산되므로 서버 비밀값이 필요하다
export function hashCode(code: string, secret: string) {
  if (!secret) throw new Error("link_secret_missing");
  return createHmac("sha256", secret).update(`customer:${code}`).digest("hex");
}

export type CodeRow = { code_hash: string; attempts: number; expires_at: string; consumed_at: string | null };
// 코드 판정: 없음, 만료, 사용됨은 code_expired, 5회 초과는 too_many_attempts, 틀리면 code_mismatch, 맞으면 ok
export function judgeCode(row: CodeRow | null, input: string, secret: string, now = Date.now()): "ok" | "code_expired" | "too_many_attempts" | "code_mismatch" {
  if (!row || row.consumed_at || Date.parse(row.expires_at) <= now) return "code_expired";
  if (row.attempts >= CODE_MAX_ATTEMPTS) return "too_many_attempts";
  const a = Buffer.from(row.code_hash), b = Buffer.from(hashCode(input.trim(), secret));
  return a.length === b.length && timingSafeEqual(a, b) ? "ok" : "code_mismatch";
}

export function sessionCookies(token: string, secure: boolean, days = SESSION_DAYS): string[] {
  const age = days * 86400;
  return COOKIE_PATHS.map((p) => `${COOKIE}=${token}; Path=${p}; Max-Age=${age}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`);
}
export const clearCookies = (secure: boolean) => sessionCookies("", secure, 0);

export function readCookie(header: string | null, name = COOKIE): string | null {
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim() || null;
  }
  return null;
}

// 합칠 연락처 고르기: 이 기기 방문자의 연락처 중 연락처 이메일이 로그인 이메일과 같은 것만
export function pickMergeable(deviceContactIds: string[], identities: { contact_id: string; kind: string; value: string }[], email: string): string[] {
  const mine = new Set(deviceContactIds);
  const want = email.trim().toLowerCase();
  return [...new Set(identities.filter((i) => i.kind === "email" && i.value.toLowerCase() === want && mine.has(i.contact_id)).map((i) => i.contact_id))];
}
