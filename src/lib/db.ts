import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

// 앱 서버 전용 클라이언트. 테이블에는 RLS 정책이 없어서 secret key 로만 읽고 쓴다.
export function db(): SupabaseClient {
  if (client) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL, SUPABASE_SECRET_KEY 가 필요합니다");
  client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

export type Contact = {
  id: string;
  email: string | null;
  name: string | null;
  mobile: string | null;
  external_id: string | null;
  visitor_token: string | null;
  last_seen_at: string | null;
  source: string;
  created_at: string;
};

export type Conversation = {
  id: string;
  contact_id: string;
  site: string | null;
  spot: string | null;
  page_url: string | null;
  status: "open" | "closed";
  unread: boolean;
  public_token: string;
  has_full_history: boolean;
  last_message_at: string;
  source: string;
  created_at: string;
};

export type Message = {
  id: string;
  conversation_id: string;
  sender: "contact" | "operator" | "bot" | "system";
  operator_email: string | null;
  body: string;
  emailed_at: string | null;
  source: string;
  created_at: string;
};
