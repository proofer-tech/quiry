import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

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
