import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import sharp from "sharp";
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
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(TIMEOUT), headers: { accept, "user-agent": "quiry-favicon/1 (+https://quiry.me)" } });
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

// SVG 에서 스크립트, 외부 참조, 이벤트 속성을 뺀다. 래스터화 전에만 쓴다
export function cleanSvg(svg: string) {
  return svg
    .replace(/<!DOCTYPE[\s\S]*?\]>|<!DOCTYPE[^>]*>|<!ENTITY[^>]*>/gi, "")
    .replace(/<(script|foreignObject|iframe|image|use|style)\b[\s\S]*?(<\/\1\s*>|\/>)/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, "")
    .replace(/\s(?:xlink:)?href\s*=\s*("(?!#)[^"]*"|'(?!#)[^']*')/gi, "")
    .replace(/url\(\s*["']?(?!#)[^)]*\)/gi, "none");
}

// ICO 는 sharp 가 못 읽으므로 가장 큰 항목을 꺼낸다. PNG 항목과 32bpp BMP 항목만 다룬다(그 밖은 null)
async function icoToSharp(buf: Buffer) {
  const n = buf.readUInt16LE(4);
  let best = { w: 0, off: 0, size: 0 };
  for (let i = 0; i < n; i++) {
    const e = 6 + i * 16, w = buf[e] || 256;
    if (w > best.w) best = { w, off: buf.readUInt32LE(e + 12), size: buf.readUInt32LE(e + 8) };
  }
  const d = buf.subarray(best.off, best.off + best.size);
  if (d.subarray(1, 4).toString() === "PNG") return sharp(d);
  const hdr = d.readUInt32LE(0), w = d.readInt32LE(4), h = d.readInt32LE(8) / 2, bpp = d.readUInt16LE(14);
  if (bpp !== 32 || w < 1 || h < 1 || w > 256 || h > 256 || d.length < hdr + w * h * 4) return null;
  const raw = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = hdr + ((h - 1 - y) * w + x) * 4, o = (y * w + x) * 4;
    raw[o] = d[s + 2]; raw[o + 1] = d[s + 1]; raw[o + 2] = d[s]; raw[o + 3] = d[s + 3];
  }
  return sharp(raw, { raw: { width: w, height: h, channels: 4 } });
}

// 메일용 32x32 PNG data URL. 실패하면 null
export async function toMailPng(dataUrl: string | null | undefined, size = 32): Promise<string | null> {
  const m = String(dataUrl ?? "").match(/^data:(image\/[a-z+.-]+);base64,(.+)$/);
  if (!m) return null;
  try {
    let buf: Buffer = Buffer.from(m[2], "base64");
    if (m[1] === "image/svg+xml") buf = Buffer.from(cleanSvg(buf.toString("utf8")));
    const img = m[1] === "image/x-icon" || m[1] === "image/vnd.microsoft.icon" ? await icoToSharp(buf) : sharp(buf, { density: 384, limitInputPixels: 4096 * 4096 });
    if (!img) return null;
    const out = await img.resize(size, size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
    return `data:image/png;base64,${out.toString("base64")}`;
  } catch { return null; }
}

// 도착 페이지의 og:site_name(링크 이동 화면 제목). head 안의 meta 만 본다. 없거나 비면 null
export function siteNameOf(html: string) {
  const end = html.search(/<\/head>/i);
  const head = end > 0 ? html.slice(0, end) : html;
  for (const tag of head.match(/<meta\b[^>]*>/gi) ?? []) {
    if ((attr(tag, "property") ?? attr(tag, "name") ?? "").toLowerCase() !== "og:site_name") continue;
    const v = (attr(tag, "content") ?? "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
    return v ? v.slice(0, 80) : null;
  }
  return null;
}

// 파비콘과 og:site_name 을 같은 요청으로 받는다(quiry link). page 는 도착 주소 그대로(경로 포함)
export async function fetchSiteMeta(page: string): Promise<{ icon: string | null; siteName: string | null }> {
  let candidates: string[];
  let siteName: string | null = null;
  try {
    const { res, url } = await get(page, "text/html");
    const html = res.ok && (res.headers.get("content-type") ?? "").includes("html") ? (await readCapped(res, MAX_HTML)).toString("utf8") : "";
    candidates = iconCandidates(html, url.toString());
    siteName = siteNameOf(html);
  } catch {
    try { candidates = [new URL("/favicon.ico", page).toString()]; } catch { return { icon: null, siteName: null }; }
  }
  for (const href of candidates.slice(0, 5)) {
    try {
      const { res } = await get(href, "image/*");
      if (!res.ok) continue;
      const buf = await readCapped(res, MAX_ICON);
      const mime = sniff(buf, (res.headers.get("content-type") ?? "").toLowerCase());
      if (mime) return { icon: `data:${mime};base64,${buf.toString("base64")}`, siteName };
    } catch { /* 다음 후보 */ }
  }
  return { icon: null, siteName };
}

export async function fetchFavicon(origin: string): Promise<string | null> {
  return (await fetchSiteMeta(origin)).icon;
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
    if (icon) Object.assign(patch, { favicon: icon, favicon_origin: origin, favicon_png: await toMailPng(icon) });
    await db().from("widgets").update(patch).eq("id", w.id);
  } catch (e) {
    console.error("favicon", w.id, (e as Error).message);
  } finally {
    inflight.delete(w.id);
  }
}

// 와일드카드가 아닌 첫 허용 도메인
export const firstConcreteOrigin = (allowed: string[]) => allowed.find((a) => /^https:\/\/[^*]+$/.test(a)) ?? null;
