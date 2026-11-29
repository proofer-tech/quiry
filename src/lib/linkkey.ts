import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { db, must } from "./db";

// 알림 링크 열쇠: 다른 기기에서도 그 대화를 열기 위한 7일짜리 서명 값.
// 형태: base64url(JSON [워크스페이스, 문의, 연락처, 식별자 종류, 식별자 값, 만든 시각, 만료 시각]) + "." + base64url(HMAC-SHA256)
// 비밀값: QUIRY_LINK_SECRET(없으면 CRON_SECRET). 값은 어디에도 출력하지 않는다.
// ponytail: 열쇠가 길다(약 300자). 문자 짧은 주소(/c/<id>)가 생기면 그 주소가 이 열쇠를 품는다.
export const LINK_KEY_TTL_MS = 7 * 24 * 3600 * 1000;
export type LinkKey = { ws: string; conv: string; contact: string; kind: string; value: string; iat: number; exp: number };

const secret = () => {
  const s = process.env.QUIRY_LINK_SECRET || process.env.CRON_SECRET;
  if (!s) throw new Error("link_secret_missing");
  return s;
};
const mac = (body: string, s: string) => createHmac("sha256", s).update(body).digest("base64url");

export function signLinkKey(k: Omit<LinkKey, "iat" | "exp">, now = Date.now(), s = secret()): string {
  const body = Buffer.from(JSON.stringify([k.ws, k.conv, k.contact, k.kind, k.value, now, now + LINK_KEY_TTL_MS])).toString("base64url");
  return `${body}.${mac(body, s)}`;
}

// 서명이 맞으면 내용을, 아니면 null. 만료는 부르는 쪽이 판단한다(만료 열쇠는 확인 화면으로 가야 해서).
export function parseLinkKey(key: string, s = secret()): LinkKey | null {
  const [body, sig, extra] = String(key).split(".");
  if (!body || !sig || extra !== undefined) return null;
  const a = Buffer.from(sig), b = Buffer.from(mac(body, s));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const [ws, conv, contact, kind, value, iat, exp] = JSON.parse(Buffer.from(body, "base64url").toString());
    if ([ws, conv, contact, kind, value].some((x) => typeof x !== "string") || typeof iat !== "number" || typeof exp !== "number") return null;
    return { ws, conv, contact, kind, value, iat, exp };
  } catch { return null; }
}

// 새 열쇠: 내용 없는 무작위 토큰. 서버에는 해시만 저장하고(link_tokens), 주소의 quiry_key 에는 토큰만 실린다.
// 이메일이나 전화번호는 토큰에 없으므로 분석 도구나 Referer 로 새어도 값이 드러나지 않는다.
const tokenHash = (t: string) => createHash("sha256").update(t).digest("hex");
export async function createLinkToken(k: Omit<LinkKey, "iat" | "exp">): Promise<string> {
  const token = randomBytes(24).toString("base64url");
  must(await db().from("link_tokens").insert({
    token_hash: tokenHash(token), workspace_id: k.ws, conversation_id: k.conv, contact_id: k.contact, kind: k.kind, value: k.value,
    expires_at: new Date(Date.now() + LINK_KEY_TTL_MS).toISOString(),
  }).select("token_hash").single());
  return token;
}
export async function readLinkToken(token: string): Promise<LinkKey | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const r = must(await db().from("link_tokens").select("workspace_id,conversation_id,contact_id,kind,value,created_at,expires_at").eq("token_hash", tokenHash(token)).maybeSingle()) as
    { workspace_id: string; conversation_id: string; contact_id: string; kind: string; value: string; created_at: string; expires_at: string } | null;
  if (!r) return null;
  return { ws: r.workspace_id, conv: r.conversation_id, contact: r.contact_id, kind: r.kind, value: r.value, iat: Date.parse(r.created_at), exp: Date.parse(r.expires_at) };
}

// 이미 보낸 옛 서명 열쇠(본문에 값이 들어 있는 형태)는 마지막 발송 뒤 7일까지만 읽어 준다.
// ponytail: 배포일 + 7일 상수. 지나면 parseLinkKey 와 이 상수를 지운다.
export const LEGACY_LINK_KEY_UNTIL = Date.parse("2026-12-07T00:00:00+09:00");
export const resolveLinkKey = async (key: string): Promise<LinkKey | null> =>
  key.includes(".") ? (Date.now() < LEGACY_LINK_KEY_UNTIL ? parseLinkKey(key) : null) : readLinkToken(key);
