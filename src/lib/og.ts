// 메시지 첫 링크의 OG 미리보기. 서버 전용(SSRF 방어 때문에 클라이언트에서 부르지 않는다).
import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import net from "node:net";
import type { Attachment } from "./attachments";

type Link = Extract<Attachment, { type: "link" }>;

export const firstUrl = (body: string) => body.match(/https?:\/\/[^\s<>"']+/i)?.[0].replace(/[).,;:!?\]]+$/, "") ?? null;

// 사설망, loopback, 링크로컬, 예약 주소. 해석된 IP 기준으로 판정한다
export function isPrivateIp(ip: string): boolean {
  const m = ip.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (m) ip = m[1];
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
  }
  return ip === "::" || ip === "::1" || /^f[cd]/.test(ip) || /^fe[89ab]/.test(ip) || ip.startsWith("ff");
}

const safeLookup = ((host: string, opts: dns.LookupOptions, cb: (...a: unknown[]) => void) => {
  dns.lookup(host, { ...opts, all: true }, (err, addrs) => {
    if (err) return cb(err);
    const list = addrs as dns.LookupAddress[];
    if (!list.length || list.some((x) => isPrivateIp(x.address))) return cb(new Error("private_address"));
    if ((opts as { all?: boolean }).all) cb(null, list);
    else cb(null, list[0].address, list[0].family);
  });
}) as unknown as net.LookupFunction;

const MAX_BYTES = 512 * 1024, MAX_REDIRECTS = 3;

function getHtml(url: string, deadline: number, hops = 0): Promise<{ html: string; url: string } | null> {
  return new Promise((resolve) => {
    let u: URL;
    try { u = new URL(url); } catch { return resolve(null); }
    if (u.protocol !== "http:" && u.protocol !== "https:") return resolve(null);
    const left = deadline - Date.now();
    if (left <= 0) return resolve(null);
    const mod = u.protocol === "https:" ? https : http;
    // IP 리터럴 호스트는 lookup 을 거치지 않으므로 직접 검사한다
    const host = u.hostname.replace(/^\[|\]$/g, "");
    if (net.isIP(host) && isPrivateIp(host)) return resolve(null);
    const req = mod.request(u, { lookup: safeLookup, timeout: left, headers: { "user-agent": "Mozilla/5.0 (compatible; QuiryLinkPreview/1.0)", accept: "text/html" } }, (res) => {
      const code = res.statusCode ?? 0;
      if (code >= 300 && code < 400 && res.headers.location) {
        res.resume();
        if (hops >= MAX_REDIRECTS) return resolve(null);
        return resolve(getHtml(new URL(res.headers.location, u).href, deadline, hops + 1));
      }
      if (code !== 200 || !/text\/html|application\/xhtml/i.test(String(res.headers["content-type"] ?? ""))) { res.resume(); return resolve(null); }
      const chunks: Buffer[] = []; let n = 0;
      res.on("data", (c: Buffer) => { n += c.length; chunks.push(c); if (n >= MAX_BYTES) { res.destroy(); resolve({ html: Buffer.concat(chunks).toString("utf8"), url: u.href }); } });
      res.on("end", () => resolve({ html: Buffer.concat(chunks).toString("utf8"), url: u.href }));
      res.on("error", () => resolve(null));
    });
    req.on("timeout", () => req.destroy());
    req.on("error", () => resolve(null));
    req.end();
  });
}

const unesc = (s: string) => s.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos|#39);/gi, (_, e: string) =>
  e === "amp" ? "&" : e === "lt" ? "<" : e === "gt" ? ">" : e === "quot" ? '"' : e === "apos" ? "'"
    : String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10) || 63));

export function parseOg(html: string, pageUrl: string): Omit<Link, "type" | "url"> | null {
  const head = html.slice(0, html.search(/<\/head>/i) > 0 ? html.search(/<\/head>/i) : undefined);
  const meta: Record<string, string> = {};
  for (const tag of head.match(/<meta\b[^>]*>/gi) ?? []) {
    const k = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1].toLowerCase();
    const v = tag.match(/\bcontent\s*=\s*"([^"]*)"|\bcontent\s*=\s*'([^']*)'/i);
    if (k && v && !(k in meta)) meta[k] = unesc((v[1] ?? v[2]).trim());
  }
  // <base href>: 첫 것만 쓴다. http(s) 가 아니거나 깨졌으면 무시하고 페이지 주소 기준
  let base = pageUrl;
  const bh = head.match(/<base\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  if (bh) { try { const b = new URL(unesc((bh[1] ?? bh[2]).trim()), pageUrl); if (b.protocol === "http:" || b.protocol === "https:") base = b.href; } catch { /* 무시 */ } }
  const title = meta["og:title"] || unesc(head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1].trim() ?? "");
  let image: string | undefined;
  if (meta["og:image"]) {
    try { const i = new URL(meta["og:image"], base); if (i.protocol === "http:" || i.protocol === "https:") image = i.href; } catch { /* 잘못된 주소는 버린다 */ }
  }
  // 파비콘: rel 에 icon 이 들어간 첫 link, 없으면 /favicon.ico
  let favicon: string | undefined;
  for (const tag of head.match(/<link\b[^>]*>/gi) ?? []) {
    if (!/\brel\s*=\s*["'][^"']*\bicon\b/i.test(tag)) continue;
    const h = tag.match(/\bhref\s*=\s*"([^"]*)"|\bhref\s*=\s*'([^']*)'/i);
    if (h) { favicon = h[1] ?? h[2]; break; }
  }
  try { const f = new URL(favicon === undefined ? "/favicon.ico" : unesc(favicon), favicon === undefined ? pageUrl : base); favicon = f.protocol === "http:" || f.protocol === "https:" ? f.href : undefined; } catch { favicon = undefined; }
  const out = { favicon: favicon?.slice(0, 500), title: title.slice(0, 200) || undefined, description: (meta["og:description"] || meta.description)?.slice(0, 300) || undefined, image: image?.slice(0, 500), site: meta["og:site_name"]?.slice(0, 100) || undefined };
  return out.title || out.description || out.image ? out : null; // 파비콘만 있는 경우는 카드로 치지 않는다
}

// 실패하거나 느리면(기본 3초) null. 메시지 저장을 막지 않는다
export async function fetchLink(url: string, timeoutMs = 3000): Promise<Link | null> {
  try {
    const r = await getHtml(url, Date.now() + timeoutMs);
    const og = r && parseOg(r.html, r.url);
    return og ? { type: "link", url, ...Object.fromEntries(Object.entries(og).filter(([, v]) => v)) } as Link : null;
  } catch { return null; }
}

// 본문의 첫 링크만 카드로 만든다
export async function linkAttachments(body: string, timeoutMs?: number): Promise<Attachment[]> {
  const u = firstUrl(body);
  const l = u && await fetchLink(u, timeoutMs);
  return l ? [l] : [];
}
