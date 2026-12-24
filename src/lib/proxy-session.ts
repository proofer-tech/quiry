import { createServerClient } from "@supabase/ssr";
import type { NextRequest, NextResponse } from "next/server";
import { authErrorIsSignedOut } from "./auth-user";
import { cookieDomain } from "./cookie-domain";

type Cookie = { name: string; value: string; options?: Record<string, unknown> };
export type SessionCarry = { cookies: Cookie[]; headers: Record<string, string> };

// 로그인 화면과 콘솔(rewrite 전 주소 기준)만 갱신한다. 위젯(/w, /c), 설치 코드, 짧은 주소, 로그아웃과 로그인 콜백은 세션을 건드리지 않는다.
// 이번 요청에서 getClaims 가 확인한 계정 id(접속 기록용)
export const sessionSub = new WeakMap<NextRequest, string>();
export const SESSION_PATH = /^\/(login|console|auth\/enter)(\/|$)/;
const AUTH_COOKIE = /^sb-.+-auth-token(\.\d+)?$/;

export function wantsSession(pathname: string, cookieNames: string[]) {
  return SESSION_PATH.test(pathname) && cookieNames.some((n) => AUTH_COOKIE.test(n));
}

// 같은 요청의 서버 컴포넌트가 새 토큰을 읽도록 요청 Cookie 헤더에 갱신 쿠키를 덮어쓴다.
export function mergeCookieHeader(header: string, list: Cookie[]) {
  const map = new Map<string, string>();
  for (const part of header.split(/;\s*/)) { const i = part.indexOf("="); if (i > 0) map.set(part.slice(0, i), part.slice(i + 1)); }
  for (const c of list) { if (c.value) map.set(c.name, c.value); else map.delete(c.name); }
  return [...map].map(([k, v]) => `${k}=${v}`).join("; ");
}

// 요청마다 한 번 getClaims 로 갱신한다. 429 나 네트워크 오류는 삼키고 쿠키를 그대로 둔다(로그아웃 판정은 화면 몫).
export async function refreshSession(req: NextRequest, claims?: (sb: ReturnType<typeof createServerClient>) => Promise<unknown>): Promise<SessionCarry | null> {
  const all = req.cookies.getAll();
  if (!wantsSession(req.nextUrl.pathname, all.map((c) => c.name))) return null;
  const carry: SessionCarry = { cookies: [], headers: {} };
  const domain = cookieDomain(req.headers.get("host"));
  const sb = createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    cookieOptions: domain ? { domain } : undefined,
    cookies: {
      getAll: () => all,
      setAll: (list, headers) => { carry.cookies = list as Cookie[]; Object.assign(carry.headers, headers); },
    },
  });
  let r: unknown;
  try { r = await (claims ? claims(sb) : sb.auth.getClaims()); } catch { return null; }
  const sub = (r as { data?: { claims?: { sub?: unknown } } | null } | null | undefined)?.data?.claims?.sub;
  if (typeof sub === "string") sessionSub.set(req, sub);
  // 갱신이 429, 5xx, 네트워크 오류로 끝나면 auth-js 가 세션을 제거하며 빈 쿠키를 setAll 로 넘긴다. 로그아웃이 아니므로 버리고 쿠키를 그대로 둔다.
  // 무효 토큰(400 계열), 세션 없음은 빈 쿠키를 그대로 싣는다.
  const err = (r as { error?: { name?: string; status?: number } | null } | null | undefined)?.error;
  if (err && !authErrorIsSignedOut(err)) return null;
  return carry.cookies.length ? carry : null;
}

export function carryToRequest(h: Headers, carry: SessionCarry | null) {
  if (carry) h.set("cookie", mergeCookieHeader(h.get("cookie") ?? "", carry.cookies));
}

export function carryToResponse<T extends NextResponse>(res: T, carry: SessionCarry | null): T {
  if (!carry) return res;
  for (const c of carry.cookies) res.cookies.set(c.name, c.value, c.options);
  for (const [k, v] of Object.entries(carry.headers)) res.headers.set(k, v);
  return res;
}

// 서버 컴포넌트, 서버 액션, 라우트 핸들러용 클라이언트(supabaseServer 의 본체, 시험 대상). getUser 가 429, 5xx, 재시도 네트워크 오류로 끝나면
// auth-js 가 세션을 제거하며 빈 쿠키를 setAll 로 넘기는데, 로그아웃이 아니므로 그 쓰기를 버린다. getUser 안에서 나온 쓰기는 끝날 때까지 모았다가 판정한다.
// 무효 토큰(400, 401, 403), 세션 없음, signOut 은 그대로 쓴다.
export function serverAuthClient(store: { getAll: () => Cookie[]; set: (name: string, value: string, options?: Record<string, unknown>) => void }, domain?: string | null) {
  let held: Cookie[] | null = null;
  const write = (list: Cookie[]) => { try { list.forEach(({ name, value, options }) => store.set(name, value, options)); } catch { /* 서버 컴포넌트에서는 쓰기 불가 */ } };
  const sb = createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    cookieOptions: domain ? { domain } : undefined,
    cookies: { getAll: () => store.getAll(), setAll: (list) => { if (held) held.push(...(list as Cookie[])); else write(list as Cookie[]); } },
  });
  const getUser = sb.auth.getUser.bind(sb.auth) as (...a: Parameters<typeof sb.auth.getUser>) => ReturnType<typeof sb.auth.getUser>;
  sb.auth.getUser = async (...a) => {
    const mine: Cookie[] = held = [];
    let r;
    try { r = await getUser(...a); } finally { held = null; }
    if (!r.error || authErrorIsSignedOut(r.error)) write(mine);
    return r;
  };
  return sb;
}
