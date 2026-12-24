import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { waitUntil } from "@vercel/functions";
import { db } from "./db";

// 접속 기록. 쿼리스트링, 쿠키, authorization 헤더, 본문은 읽지도 저장하지도 않는다.
// 호출 쪽이 waitUntil(recordAccess(...)) 로 응답 뒤에 쓴다. 실패는 서버 로그에만 남기고 삼킨다.
export type AccessKind = "console" | "widget" | "api" | "mcp" | (string & {});
export type AccessWho = { accountId?: string | null; workspaceId?: string | null; visitorId?: string | null; status?: number | null; method?: string; path?: string };

const cut = (s: string | null | undefined, n: number) => (s ? s.slice(0, n) : null);

export async function recordAccess(src: Request | Headers, kind: AccessKind, who: AccessWho = {}): Promise<void> {
  try {
    const h = src instanceof Request ? src.headers : src;
    const raw = who.path ?? (src instanceof Request ? new URL(src.url).pathname : "");
    const path = raw.split(/[?#]/)[0];
    const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "";
    const r = await db().from("access_logs").insert({
      kind, method: who.method ?? (src instanceof Request ? src.method : null), path: cut(path, 200), ip: cut(ip, 64),
      user_agent: cut(h.get("user-agent"), 300), status: who.status ?? null,
      account_id: who.accountId ?? null, workspace_id: who.workspaceId ?? null, visitor_id: cut(who.visitorId, 100),
    });
    if (r.error) console.error("access_logs:", r.error.message);
  } catch (e) { console.error("access_logs:", (e as Error).message); }
}

// 요청 하나의 신원 칸. logged() 가 열고, 인증을 거치는 곳(requireAccount, throttle, authVisitor)이 noteWho 로 채운다. 칸이 없으면(logged 밖) 아무 일도 하지 않는다.
const als = new AsyncLocalStorage<AccessWho>();
export function noteWho(w: AccessWho) { const s = als.getStore(); if (s) for (const [k, v] of Object.entries(w)) if (v) (s as Record<string, unknown>)[k] = v; }

// 라우트 핸들러 감싸기: 응답을 돌려준 뒤(waitUntil) 한 줄을 쓴다. skip 이 true 인 요청(주기적 폴링 등)은 남기지 않는다. 핸들러가 던져도 500 으로 남기고 다시 던진다.
export function logged<A extends [Request, ...unknown[]]>(kind: AccessKind, fn: (...a: A) => Promise<Response>, skip?: (req: Request, ...rest: A extends [Request, ...infer R] ? R : never) => boolean | Promise<boolean>) {
  return async (...a: A): Promise<Response> => {
    const who: AccessWho = {};
    let status = 500;
    try {
      const res = await als.run(who, () => fn(...a));
      status = res.status;
      return res;
    } finally {
      const [req, ...rest] = a;
      waitUntil((async () => { try { if (!(await skip?.(req, ...(rest as never)))) await recordAccess(req, kind, { ...who, status }); } catch { /* 기록은 응답을 막지 않는다 */ } })());
    }
  };
}

// 워크스페이스 slug -> id (페이지 요청의 기록용). ponytail: 프로세스 메모리 캐시, slug 가 바뀌면 인스턴스가 바뀔 때까지 옛 값
const slugs = new Map<string, string | null>();
export async function wsIdOfSlug(slug: string): Promise<string | null> {
  if (!slug || slug.length > 80) return null;
  if (slugs.has(slug)) return slugs.get(slug)!;
  try {
    const r = await db().from("workspaces").select("id").eq("slug", slug).maybeSingle();
    const id = (r.data as { id: string } | null)?.id ?? null;
    if (slugs.size > 500) slugs.clear();
    slugs.set(slug, id);
    return id;
  } catch { return null; }
}
