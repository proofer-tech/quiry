// 로그인, 로그아웃 뒤 돌아갈 주소(next)를 같은 사이트 경로로만 받는다.
// "//evil.com" 과 "/\evil.com" 은 브라우저와 URL 파서가 바깥 주소로 읽으므로 버린다(오픈 리디렉트 방지).
// 해석한 결과의 origin 이 기준 origin 과 같을 때만 경로+쿼리+해시를 돌려준다.
const BASE = "https://same.invalid";

export function safeNext(next: unknown, fallback = "/console"): string {
  if (typeof next !== "string" || !next.startsWith("/") || /[\\\s\u0000-\u001f]/.test(next)) return fallback;
  try {
    const u = new URL(next, BASE);
    return u.origin === BASE ? u.pathname + u.search + u.hash : fallback;
  } catch {
    return fallback;
  }
}
