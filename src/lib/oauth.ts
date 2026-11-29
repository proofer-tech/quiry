import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { db, must } from "./db";

// MCP OAuth 공통. 토큰은 해시로만 저장한다(원문은 발급 응답에만 나간다).
export const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const rand = (prefix: string) => `${prefix}${randomBytes(32).toString("base64url")}`;
export const ACCESS_TTL = 3600;               // 초
export const REFRESH_TTL = 30 * 86400;        // 초
export const CODE_TTL = 600;                  // 초
export const MCP_KEYS = ["conversation.read.all", "conversation.reply", "conversation.note", "conversation.status", "conversation.assign", "contact.read", "contact.pii.read", "audit.read"];
export const pkce = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");
export const inSec = (s: number) => new Date(Date.now() + s * 1000).toISOString();

export type OClient = { client_id: string; client_name: string | null; redirect_uris: string[] };
export async function clientOf(id: unknown): Promise<OClient | null> {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  return must(await db().from("oauth_clients").select("client_id,client_name,redirect_uris").eq("client_id", id).maybeSingle()) as OClient | null;
}

/** 새 액세스와 리프레시 토큰 한 쌍의 원문과 저장용 열 */
export function mint() {
  const access = rand("qoa_"), refresh = rand("qor_");
  return { access, refresh, cols: { access_hash: sha(access), access_expires_at: inSec(ACCESS_TTL), refresh_hash: sha(refresh), refresh_expires_at: inSec(REFRESH_TTL) } };
}
