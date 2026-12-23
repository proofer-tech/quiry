import "server-only";
import { waitUntil } from "@vercel/functions";
import { db } from "./db";
import { aiKind } from "./ai-kind";

// llms.txt 와 매뉴얼 원문 읽기를 한 줄 기록한다. 응답 뒤(waitUntil)에 쓰고 실패해도 응답을 막지 않는다. IP 는 받지도 저장하지도 않는다.
export function recordAiRead(req: Request, path: string) {
  const ua = req.headers.get("user-agent") ?? "";
  const row = { host: (req.headers.get("host") ?? "").split(":")[0].toLowerCase(), path, user_agent: ua.slice(0, 300) || null, referer: (req.headers.get("referer") ?? "").slice(0, 300) || null, ai_kind: aiKind(ua) };
  try { waitUntil(Promise.resolve(db().from("ai_reads").insert(row)).catch(() => {})); } catch { /* 기록 없이 */ }
}
