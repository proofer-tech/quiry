import "server-only";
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
