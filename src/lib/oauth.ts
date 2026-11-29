import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { request } from "node:https";
import { lookup } from "node:dns";
import { isIP } from "node:net";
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

const CLAUDE_CB = "https://claude.ai/api/mcp/auth_callback";
/** 허용 redirect_uri: Claude 콜백과 localhost. 동적 등록과 CIMD 가 같은 규칙을 쓴다. */
export function allowedRedirect(u: unknown): u is string {
  if (typeof u !== "string" || u.length > 500) return false;
  if (u === CLAUDE_CB) return true;
  try {
    const x = new URL(u);
    return x.protocol === "http:" && (x.hostname === "localhost" || x.hostname === "127.0.0.1") && !x.username && !x.password && !x.hash;
  } catch { return false; }
}

export function privateIp(ip: string): boolean {
  if (ip.includes(":")) {
    const l = ip.toLowerCase();
    if (l.startsWith("::ffff:")) return privateIp(l.slice(7));
    return l === "::" || l === "::1" || /^f[cd]/.test(l) || /^fe[89ab]/.test(l);
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || a >= 224;
}

const DOC_MAX = 5 * 1024, DOC_TIMEOUT = 5000, DOC_TTL = 300_000;
/** https 한정, 리다이렉트 없음, 연결 시점 DNS 결과가 사설 주소면 거절(재바인딩 방지), 5초, 5KB */
export function fetchDoc(url: URL): Promise<unknown> {
  return new Promise((resolve) => {
    const done = (v: unknown) => resolve(v);
    const req = request(url, {
      method: "GET", headers: { accept: "application/json" }, timeout: DOC_TIMEOUT,
      lookup: (host, opts, cb) => lookup(host, { ...opts, all: true }, (e, addrs) => {
        if (e || !addrs.length || addrs.some((a) => privateIp(a.address))) return cb(e ?? new Error("blocked"), "", 4);
        if (opts.all) cb(null, addrs); else cb(null, addrs[0].address, addrs[0].family);
      }),
    }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return done(null); }
      let n = 0; const buf: Buffer[] = [];
      res.on("data", (d: Buffer) => { n += d.length; if (n > DOC_MAX) { req.destroy(); done(null); } else buf.push(d); });
      res.on("end", () => { try { done(JSON.parse(Buffer.concat(buf).toString("utf8"))); } catch { done(null); } });
      res.on("error", () => done(null));
    });
    req.on("timeout", () => { req.destroy(); done(null); });
    req.on("error", () => done(null));
    req.end();
  });
}

export function cimdUrl(id: string): URL | null {
  if (id.length > 500) return null;
  try {
    const u = new URL(id);
    if (u.protocol !== "https:" || u.username || u.password || u.hash || !u.pathname || u.pathname === "/" || isIP(u.hostname.replace(/^\[|\]$/g, "")) || u.hostname === "localhost" || u.href !== id) return null;
    return u;
  } catch { return null; }
}

export type OClient = { client_id: string; client_name: string | null; redirect_uris: string[]; workspace_id: string | null; client_secret_hash: string | null };
const COLS = "client_id,client_name,redirect_uris,workspace_id,client_secret_hash";
/** 동적 등록 uuid 또는 CIMD URL 을 해석한다. CIMD 는 문서를 검증해 oauth_clients 행으로 캐시(5분)하고 내부 uuid 를 돌려준다. */
export async function clientOf(id: unknown): Promise<OClient | null> {
  if (typeof id !== "string") return null;
  if (/^[0-9a-f-]{36}$/i.test(id)) return must(await db().from("oauth_clients").select(COLS).eq("client_id", id).is("client_uri", null).is("revoked_at", null).maybeSingle()) as OClient | null;
  const url = cimdUrl(id);
  if (!url) return null;
  const hit = must(await db().from("oauth_clients").select(`${COLS},fetched_at`).eq("client_uri", id).maybeSingle()) as (OClient & { fetched_at: string | null }) | null;
  if (hit?.fetched_at && Date.now() - new Date(hit.fetched_at).getTime() < DOC_TTL) return hit;
  const d = (await fetchDoc(url)) as { client_id?: unknown; client_name?: unknown; redirect_uris?: unknown } | null;
  if (!d || d.client_id !== id || !Array.isArray(d.redirect_uris) || !d.redirect_uris.length || d.redirect_uris.length > 10 || !d.redirect_uris.every(allowedRedirect)) return null;
  // 화면에 나가는 이름: 100자 제한, 제어 문자 제거(출력 이스케이프는 React 가 한다)
  const name = typeof d.client_name === "string" ? d.client_name.replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 100) || null : null;
  const row = { client_uri: id, client_name: name, redirect_uris: d.redirect_uris as string[], fetched_at: new Date().toISOString() };
  return must(await db().from("oauth_clients").upsert(row, { onConflict: "client_uri" }).select(COLS).single()) as OClient;
}

/** 새 액세스와 리프레시 토큰 한 쌍의 원문과 저장용 열 */
export function mint() {
  const access = rand("qoa_"), refresh = rand("qor_");
  return { access, refresh, cols: { access_hash: sha(access), access_expires_at: inSec(ACCESS_TTL), refresh_hash: sha(refresh), refresh_expires_at: inSec(REFRESH_TTL) } };
}

/** 토큰 엔드포인트 클라이언트 인증: client_secret_basic, client_secret_post, 시크릿 없는 공개 클라이언트(PKCE만) */
export async function authClient(req: Request, f: URLSearchParams): Promise<OClient | null> {
  let id = f.get("client_id"), secret = f.get("client_secret");
  const b = /^Basic (.+)$/i.exec(req.headers.get("authorization") ?? "");
  if (b) {
    const [i, ...r] = Buffer.from(b[1], "base64").toString().split(":");
    id = decodeURIComponent(i); secret = decodeURIComponent(r.join(":"));
  }
  const c = await clientOf(id);
  if (!c) return null;
  if (!c.client_secret_hash) return c; // 공개 클라이언트
  const a = Buffer.from(sha(secret ?? "")), h = Buffer.from(c.client_secret_hash);
  return a.length === h.length && timingSafeEqual(a, h) ? c : null;
}
