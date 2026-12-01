import "server-only";
import { db, must, rpc } from "@/lib/db";

// 채팅 공통 모듈의 서버 쪽. client key 컬럼(messages.client_key)이 아직 없어도 깨지지 않는다.
export const keyOf = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(v) ? v : null);
const noCol = (e: { code?: string; message: string } | null) => !!e && (e.code === "42703" || /client_key/.test(e.message));

/** 메시지 목록 조회에 client_key 를 붙인다. 컬럼이 없으면 빼고 다시 읽는다 */
export async function selectMsgs<T>(cols: string, q: (c: string) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>): Promise<T[]> {
  let r = await q(`${cols},client_key`);
  if (noCol(r.error)) r = await q(cols);
  return must(r as { data: T[] | null; error: { message: string } | null });
}

/** 같은 key 로 이미 저장된 메시지가 있으면 돌려준다(다시 보내기 중복 방지). by 는 대화 또는 보낸 연락처 */
export async function savedByKey(key: string, by: { conversation?: string | null; contact?: string }): Promise<{ id: string; conversation_id: string } | null> {
  let q = db().from("messages").select("id,conversation_id").eq("client_key", key);
  q = by.conversation ? q.eq("conversation_id", by.conversation) : q.eq("sender_contact_id", by.contact ?? "");
  const { data, error } = await q.limit(1).maybeSingle();
  if (error) return null;
  return data as { id: string; conversation_id: string } | null;
}

/** 저장된 메시지에 key 를 붙인다. 실패해도 보내기는 성공이다 */
export async function tagKey(id: string, key: string) {
  await rpc("cmd_message_tag_key", { p_message: id, p_key: key }).catch(() => null);
}

/** 입력 중 신호: 실시간 채널 broadcast(서버가 권한을 확인한 뒤 보낸다. 새 테이블 없음) */
export async function broadcastTyping(topics: string[], payload: { conversation_id: string; who: "contact" | "operator"; account_id?: string; on: boolean }) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return;
  await fetch(`${url}/realtime/v1/api/broadcast`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messages: topics.map((topic) => ({ topic, event: "typing", payload: { type: "typing", payload }, private: true })) }),
    signal: AbortSignal.timeout(3000),
  }).catch(() => null);
}
