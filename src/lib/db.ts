import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

// 앱 서버 전용. 쓰기는 모두 명령 함수(cmd_*)를 거쳐 이벤트가 함께 남는다.
export function db(): SupabaseClient {
  if (client) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SECRET_KEY are required");
  client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

export function must<T>(r: { data: T | null; error: { message: string; code?: string } | null }): T {
  if (r.error) throw Object.assign(new Error(r.error.message), { code: (r.error as { code?: string }).code });
  return r.data as T;
}

export async function rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  return must(await db().rpc(fn, args)) as T;
}

let workerSecret: string | null = null;
export async function getWorkerSecret() {
  if (!workerSecret) workerSecret = await rpc<string>("secret", { p_name: "worker_secret" });
  return workerSecret;
}

export type EventRow = {
  id: number;
  workspace_id: string;
  type: string;
  aggregate_type: string;
  aggregate_id: string;
  actor: { type?: string; id?: string };
  payload: Record<string, unknown>;
  created_at: string;
};
