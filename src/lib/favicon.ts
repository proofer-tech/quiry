import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { db } from "./db";

// 위젯이 설치된 사이트의 파비콘을 받아 widgets.favicon 에 data URL 로 저장한다.
// 받는 곳은 위젯의 allowed_origins 에 있는 https 사이트로만 시작하고, 사설망 주소는 막는다.

const MAX_HTML = 512 * 1024;
const MAX_ICON = 100 * 1024;
const TIMEOUT = 5000;
const STALE_MS = 7 * 24 * 3600 * 1000;
const RETRY_MS = 6 * 3600 * 1000;

function privateIp(ip: string) {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v.startsWith("::ffff:")) return privateIp(v.slice(7));
    return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb");
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

export async function safeUrl(raw: string) {
  const u = new URL(raw);
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) throw new Error("blocked_url");
  const addrs = isIP(u.hostname) ? [{ address: u.hostname }] : await lookup(u.hostname, { all: true });
  if (!addrs.length || addrs.some((x) => privateIp(x.address))) throw new Error("blocked_host");
  return u;
}

// 리다이렉트는 3번까지, 매번 주소를 다시 검사한다
async function get(raw: string, accept: string): Promise<{ res: Response; url: URL }> {
  let url = await safeUrl(raw);
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(TIMEOUT), headers: { accept, "user-agent": "quiry-favicon/1 (+https://quiry.vercel.app)" } });
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) { url = await safeUrl(new URL(loc, url).toString()); continue; }
    return { res, url };
  }
  throw new Error("too_many_redirects");
}

async function readCapped(res: Response, max: number) {
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > max) throw new Error("too_large");
  const reader = res.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel(); throw new Error("too_large"); }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"))?.slice(1).find((x) => x !== undefined) ?? null;

// <link rel=icon> 후보를 작은 화면(16~32px, 레티나 2배)에 맞는 순서로 정렬한다
export function iconCandidates(html: string, base: string) {
  const end = html.search(/<\/head>/i);
  const head = end > 0 ? html.slice(0, end) : html;
  const out: { href: string; score: number }[] = [];
  for (const tag of head.match(/<link\b[^>]*>/gi) ?? []) {
    const rel = (attr(tag, "rel") ?? "").toLowerCase().split(/\s+/);
    const href = attr(tag, "href");
    if (!href || href.startsWith("data:")) continue;
    const isIcon = rel.includes("icon"), isApple = rel.some((r) => r.startsWith("apple-touch-icon"));
    if (!isIcon && !isApple) continue;
    let abs: string;
    try { abs = new URL(href, base).toString(); } catch { continue; }
    const type = (attr(tag, "type") ?? "").toLowerCase();
    const sizes = (attr(tag, "sizes") ?? "").toLowerCase();
    const px = Math.max(0, ...sizes.split(/\s+/).map((s) => Number(s.split("x")[0]) || 0));
    let score: number;
    if (type.includes("svg") || /\.svg(\?|$)/i.test(abs) || sizes === "any") score = 1000;
    else if (isApple) score = 200;
    else if (px >= 32 && px <= 192) score = 600 - Math.abs(px - 64);
    else if (px) score = 300 - Math.abs(px - 64) / 10;
    else score = 350;
    out.push({ href: abs, score });
  }
  out.sort((a, b) => b.score - a.score);
  const list = out.map((x) => x.href);
  list.push(new URL("/favicon.ico", base).toString());
  return [...new Set(list)];
}

function sniff(buf: Buffer, declared: string): string | null {
  if (buf.length < 4) return null;
  if (buf[0] === 0x89 && buf.subarray(1, 4).toString() === "PNG") return "image/png";
  if (buf[0] === 0 && buf[1] === 0 && buf[2] === 1 && buf[3] === 0) return "image/x-icon";
  if (buf[0] === 0xff && buf[1] === 0xd8) return "image/jpeg";
  if (buf.subarray(0, 3).toString() === "GIF") return "image/gif";
  if (buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") return "image/webp";
  const head = buf.subarray(0, 1024).toString("utf8");
  if ((declared.includes("svg") || /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(head)) && /<svg[\s>]/i.test(head)) return "image/svg+xml";
  return null;
}

export async function fetchFavicon(origin: string): Promise<string | null> {
  let candidates: string[];
  try {
    const { res, url } = await get(origin, "text/html");
    const html = res.ok && (res.headers.get("content-type") ?? "").includes("html") ? (await readCapped(res, MAX_HTML)).toString("utf8") : "";
    candidates = iconCandidates(html, url.toString());
  } catch {
    candidates = [new URL("/favicon.ico", origin).toString()];
  }
  for (const href of candidates.slice(0, 5)) {
    try {
      const { res } = await get(href, "image/*");
      if (!res.ok) continue;
      const buf = await readCapped(res, MAX_ICON);
      const mime = sniff(buf, (res.headers.get("content-type") ?? "").toLowerCase());
      if (mime) return `data:${mime};base64,${buf.toString("base64")}`;
    } catch { /* 다음 후보 */ }
  }
  return null;
}

// "https://*.proofer.tech" 같은 와일드카드도 받는다
export function originAllowed(origin: string, allowed: string[]) {
  return allowed.some((a) => {
    if (a === origin) return true;
    const m = a.match(/^https:\/\/\*\.(.+)$/);
    return !!m && origin.startsWith("https://") && origin.endsWith(`.${m[1]}`);
  });
}

const inflight = new Set<string>();

// 없거나 7일 지났으면 다시 받는다. 실패해도 시도 시각을 남겨 6시간 동안은 다시 시도하지 않는다
// favicon_origin 은 성공했을 때만 채워지므로 "가진 적 있음" 표시로 쓴다(본문 100KB 를 매번 읽지 않으려고)
export async function refreshFavicon(w: { id: string; favicon_origin?: string | null; favicon_fetched_at?: string | null }, origin: string, force = false) {
  if (inflight.has(w.id)) return;
  const at = w.favicon_fetched_at ? Date.parse(w.favicon_fetched_at) : 0;
  const has = !!w.favicon_origin;
  if (!force && at && Date.now() - at < (has ? STALE_MS : RETRY_MS)) return;
  inflight.add(w.id);
  try {
    const icon = await fetchFavicon(origin);
    const patch: Record<string, unknown> = { favicon_fetched_at: new Date().toISOString() };
    if (icon) Object.assign(patch, { favicon: icon, favicon_origin: origin });
    await db().from("widgets").update(patch).eq("id", w.id);
  } catch (e) {
    console.error("favicon", w.id, (e as Error).message);
  } finally {
    inflight.delete(w.id);
  }
}

// 와일드카드가 아닌 첫 허용 도메인
export const firstConcreteOrigin = (allowed: string[]) => allowed.find((a) => /^https:\/\/[^*]+$/.test(a)) ?? null;
