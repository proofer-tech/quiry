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

// PostgREST 는 한 번에 1000줄까지만 준다. 범위를 옮겨 가며 끝까지 읽는다. make 는 부를 때마다 새 조회를 만든다
type Ranged = { order(col: string): Ranged; range(from: number, to: number): PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }> };
export async function readAll<T>(make: () => unknown, keys: string[]) {
  const out: T[] = [];
  for (;;) {
    const part = must(await keys.reduce((q, k) => q.order(k), make() as Ranged).range(out.length, out.length + 999)) as T[];
    out.push(...part);
    if (part.length < 1000) return out;
  }
}

// .in() 은 id 를 주소에 싣는다. uuid 200개를 조금 넘으면 URI too long(414)이라 100개씩 끊는다
export const parts = <T>(ids: T[]) => Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, i * 100 + 100));

// id 조각마다 끝까지 읽어 합친다. 조각을 넘는 순서는 지켜지지 않으니 필요하면 부르는 쪽이 다시 정렬한다
export async function readIn<T>(ids: string[], make: (part: string[]) => unknown, keys: string[]) {
  const out: T[] = [];
  for (const p of parts(ids)) out.push(...await readAll<T>(() => make(p), keys));
  return out;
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
