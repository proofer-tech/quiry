// quiry 센드 메일 본문: 블록 정리와 메일 HTML 만들기. 서버와 미리보기 화면이 같은 함수를 쓴다(의존성 없음).
// 블록은 메일 앱에서 깨지지 않는 것만 둔다: p(본문), h1(큰 제목), h2(작은 제목), quote(인용), ul(글머리 목록), ol(번호 목록), img(이미지), btn(버튼), hr(구분선), sp(여백).
// 글은 조각(Run)의 배열이다: 굵게(b), 기울임(i), 링크(href), 받는 사람 이름 자리표시자(v). 보낼 HTML 은 표 레이아웃, 인라인 스타일, 너비 600px, 웹 안전 글꼴만 쓴다.

export type Run = { text: string; b?: true; i?: true; href?: string; v?: true };
export type Block =
  | { type: "p" | "h1" | "h2" | "quote"; runs: Run[] }
  | { type: "ul" | "ol"; items: Run[][] }
  | { type: "img"; url: string; alt: string }
  | { type: "btn"; label: string; url: string; color?: string } // color: #RRGGBB. 없으면 워크스페이스 기본 버튼 색
  | { type: "hr" }
  | { type: "sp"; size: 16 | 32 | 48 };

export const MAX_BLOCKS = 100;
export const MAX_TEXT = 8000;
const URL_RE = /^https?:\/\/[^\s<>\x22\x27]+$/i;

export const isHttpUrl = (u: unknown): u is string => typeof u === "string" && u.length <= 2000 && URL_RE.test(u);
export const isHttpsUrl = (u: unknown): u is string => isHttpUrl(u) && u.toLowerCase().startsWith("https://");

// ---- 버튼 색: 블록 color > 워크스페이스 기본 버튼 색 > 서비스 색. 글자는 흰색 우선: 흰 글자의 WCAG 대비가 3:1 이상이면 흰색, 아래인 밝은 버튼만 검정(시안 PR #138) ----
export const BTN_COLOR = "#C2410C";
export const isHex = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
export const btnColor = (blockColor?: string | null, wsColor?: string | null) => (isHex(blockColor) ? blockColor : isHex(wsColor) ? wsColor : BTN_COLOR).toUpperCase();
const lum = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
export const btnInk = (bg: string) => (1.05 / (lum(isHex(bg) ? bg : BTN_COLOR) + 0.05) >= 3 ? "#FFFFFF" : "#000000");

import { fillVars, type Vars } from "./send-vars";

// 본문의 {이름}(이름) 자리표시자. 코드에는 한글 리터럴을 쓰지 않는다
export const NAME_TOKEN = /\{(?:이름|name)\}/g;
export const fillName = (s: string, name: string | null | undefined, fallback: string) => s.replace(NAME_TOKEN, (name ?? "").trim() || fallback);
// 치환자 전체({이름|기본값}, 필드, 열 포함). 값 없는 치환자는 빈 글로 두고 제외 판정은 send-vars 의 tally 가 한다
export const fillVarsText = (s: string, v: Vars, fallback: string) => fillVars(s, v, fallback).text;

const URL_IN_TEXT = /https?:\/\/[^\s<>\x22\x27]+/g;
const trimUrl = (u: string) => u.replace(/[.,)\]!?]+$/, "");

// ---- 정리: 저장 전에 들어온 값을 믿지 않고 모양을 맞춘다 ----
const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");

// 예전 형식(text 한 덩어리)의 글을 조각으로: {이름} 은 자리표시자, 주소는 링크
function legacyRuns(text: string): Run[] {
  const out: Run[] = [];
  const parts = text.split(NAME_TOKEN);
  parts.forEach((part, k) => {
    if (k > 0) out.push({ text: "", v: true });
    let last = 0;
    for (const m of part.matchAll(URL_IN_TEXT)) {
      const u = trimUrl(m[0]), at = m.index ?? 0;
      if (at > last) out.push({ text: part.slice(last, at) });
      out.push({ text: u, href: u });
      last = at + u.length;
    }
    if (last < part.length) out.push({ text: part.slice(last) });
  });
  return out.filter((r) => r.v || r.text);
}

function cleanRuns(input: unknown): Run[] {
  if (!Array.isArray(input)) return [];
  const out: Run[] = [];
  let budget = MAX_TEXT;
  for (const r of input.slice(0, 400)) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    if (o.v) { out.push({ text: "", v: true }); continue; }
    const text = str(o.text, budget);
    if (!text) continue;
    budget -= text.length;
    const run: Run = { text };
    if (o.b) run.b = true;
    if (o.i) run.i = true;
    if (isHttpUrl(o.href)) run.href = o.href;
    const last = out[out.length - 1];
    if (last && !last.v && last.b === run.b && last.i === run.i && last.href === run.href) last.text += text; else out.push(run);
    if (budget <= 0) break;
  }
  return out;
}

export function cleanBlocks(input: unknown): Block[] {
  if (!Array.isArray(input)) return [];
  const out: Block[] = [];
  for (const b of input.slice(0, MAX_BLOCKS)) {
    if (!b || typeof b !== "object") continue;
    const o = b as Record<string, unknown>;
    const t = o.type;
    if (t === "p" || t === "h1" || t === "h2" || t === "quote") out.push({ type: t, runs: cleanRuns(o.runs) });
    else if (t === "ul" || t === "ol") out.push({ type: t, items: (Array.isArray(o.items) ? o.items : []).slice(0, 100).map(cleanRuns) });
    else if (t === "img") out.push({ type: "img", url: isHttpUrl(o.url) ? o.url : "", alt: str(o.alt, 200) });
    else if (t === "btn") out.push({ type: "btn", label: str(o.label, 60), url: isHttpUrl(o.url) ? o.url : "", ...(isHex(o.color) ? { color: o.color.toUpperCase() } : {}) });
    else if (t === "hr") out.push({ type: "hr" });
    else if (t === "sp") out.push({ type: "sp", size: o.size === 16 || o.size === "16" ? 16 : o.size === 48 || o.size === "48" ? 48 : 32 });
    // 1단계에서 저장한 형식: heading, text, image, button, divider
    else if (t === "heading") out.push({ type: "h2", runs: cleanRuns(legacyRuns(str(o.text, 200))) });
    else if (t === "text") out.push({ type: "p", runs: cleanRuns(legacyRuns(str(o.text, MAX_TEXT))) });
    else if (t === "image") out.push({ type: "img", url: isHttpUrl(o.url) ? o.url : "", alt: str(o.alt, 200) });
    else if (t === "button") out.push({ type: "btn", label: str(o.label, 60), url: isHttpUrl(o.url) ? o.url : "" });
    else if (t === "divider") out.push({ type: "hr" });
  }
  return out;
}

const runsOf = (b: Block): Run[][] => (b.type === "ul" || b.type === "ol" ? b.items : "runs" in b ? [b.runs] : []);
const hasText = (rs: Run[]) => rs.some((r) => r.v || r.text.trim());
export const isEmptyBlock = (b: Block) => (b.type === "p" || b.type === "h1" || b.type === "h2" || b.type === "quote") && !hasText(b.runs);

// 본문에 들어 있는 모든 주소(버튼 주소와 링크 걸린 글). 링크가 켜져 있으면 이 주소들을 quiry 링크로 바꾼다
export function linkUrls(blocks: Block[]): string[] {
  const set = new Set<string>();
  for (const b of blocks) {
    if (b.type === "btn" && isHttpUrl(b.url)) set.add(b.url);
    for (const rs of runsOf(b)) for (const r of rs) if (r.href && isHttpUrl(r.href)) set.add(r.href);
  }
  return [...set];
}

export const esc = (s: string) => s.replace(/[&<>\x22\x27]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export type Sender = { btn_color?: string /* 워크스페이스 기본 버튼 색 */; company?: string; address?: string; contact?: string; from_name?: string; reply_to?: string; unsub_text?: string; sms_free?: string; sms_numbers?: { number: string; default?: boolean }[] };
export type RenderInput = {
  subject: string; preheader: string; blocks: Block[];
  name: string | null; // 받는 사람 이름
  nameFallback: string; // 이름이 없을 때 {이름} 자리에 넣는 말
  vars?: Vars; // 이메일, 전화, 추가 필드, 파일 열. 없으면 이름만 치환한다(옛 발송)
  sender: Sender; brandName: string; logo?: string | null; // logo: 맨 위 이름 앞의 그림(고지 메일의 사이트 아이콘)
  unsubUrl: string; replyNote: string; unsubLabel: string; sentByLabel: string | null; // sentByLabel 이 null 이면 quiry 표시를 뺀다(Business)
  linkMap?: Record<string, string>; // 본문 주소 -> quiry 링크 주소
  accent?: string; // 본문 링크 색. 없으면 서비스 색
  ad?: { prefix: string; consent: string; pre: string; tail: string }; // 광고 메일 하단 문구(D19). 있으면 광고 하단으로 바꾼다
};

// 광고 메일은 제목 앞에 (광고)가 늘 붙는다. 이미 적혀 있으면 한 번만 남긴다.
export const AD_TAG = "(광고)";
export const stripAd = (s: string) => s.replace(/^\s*\(광고\)\s*/, "");
export const withPurpose = (subject: string, purpose: string | null | undefined) => (purpose === "ad" ? `${AD_TAG} ${stripAd(subject)}` : subject);

const FONT = "-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',Arial,sans-serif";
const INK = "#1F2330", SUB = "#6B7080", PAGE = "#F4F4F6";
const mapUrl = (u: string, m?: Record<string, string>) => m?.[u] ?? u;

// 하단 quiry 유입 배지: 한 줄 전체가 링크. 본문 링크가 아니라 linkMap(클릭 추적)에 들어가지 않는다. utm_campaign 은 넣지 않는다
const BADGE_URL = "https://quiry.me/?utm_source=send&utm_medium=badge";
function badge(label: string | null): string {
  if (!label) return "";
  return `<br><a href="${BADGE_URL}" target="_blank" style="color:#9AA0AE;text-decoration:none;">${esc(label)}</a>`;
}

export function renderMail(r: RenderInput): { html: string; text: string } {
  const acc = isHex(r.accent) ? r.accent : BTN_COLOR;
  const vars: Vars = { ...r.vars, name: r.name };
  const f = (s: string) => fillVarsText(s, vars, r.nameFallback);
  const runsHtml = (rs: Run[]) => rs.map((x) => {
    let h = esc(x.v ? (r.name ?? "").trim() || r.nameFallback : f(x.text)).replace(/\n/g, "<br>");
    if (x.b) h = `<strong style="font-weight:bold;">${h}</strong>`;
    if (x.i) h = `<em style="font-style:italic;">${h}</em>`;
    if (x.href && isHttpUrl(x.href)) h = `<a href="${esc(mapUrl(x.href, r.linkMap))}" target="_blank" style="color:${acc};text-decoration:underline;">${h}</a>`;
    return h;
  }).join("");
  const runsText = (rs: Run[]) => rs.map((x) => (x.v ? (r.name ?? "").trim() || r.nameFallback : f(x.text)) + (x.href && isHttpUrl(x.href) && x.href !== x.text ? ` (${mapUrl(x.href, r.linkMap)})` : "")).join("");
  const row = (inner: string, pad: string) => `<tr><td style="padding:${pad};font-family:${FONT};font-size:16px;line-height:1.7;color:${INK};">${inner}</td></tr>\n`;
  let rows = "";
  const text: string[] = [];
  for (const b of r.blocks) {
    if (b.type === "p") { if (hasText(b.runs)) { rows += row(`<p style="margin:0;">${runsHtml(b.runs)}</p>`, "0 32px 16px"); text.push(runsText(b.runs)); } }
    else if (b.type === "h1") { if (hasText(b.runs)) { rows += row(`<h1 style="margin:0;font-size:26px;line-height:1.35;font-weight:bold;">${runsHtml(b.runs)}</h1>`, "8px 32px 16px"); text.push(runsText(b.runs)); } }
    else if (b.type === "h2") { if (hasText(b.runs)) { rows += row(`<h2 style="margin:0;font-size:20px;line-height:1.4;font-weight:bold;">${runsHtml(b.runs)}</h2>`, "8px 32px 12px"); text.push(runsText(b.runs)); } }
    else if (b.type === "quote") {
      if (hasText(b.runs)) {
        rows += row(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-left:3px solid ${INK};padding:2px 0 2px 14px;font-family:${FONT};font-size:16px;line-height:1.7;color:#3A3F4E;">${runsHtml(b.runs)}</td></tr></table>`, "0 32px 16px");
        text.push(`> ${runsText(b.runs)}`);
      }
    } else if (b.type === "ul" || b.type === "ol") {
      const items = b.items.filter(hasText);
      if (items.length) {
        rows += row(`<${b.type} style="margin:0;padding:0 0 0 22px;">${items.map((it) => `<li style="margin:0 0 4px;">${runsHtml(it)}</li>`).join("")}</${b.type}>`, "0 32px 16px");
        text.push(items.map((it, k) => `${b.type === "ol" ? `${k + 1}.` : "-"} ${runsText(it)}`).join("\n"));
      }
    } else if (b.type === "img") {
      if (isHttpUrl(b.url)) rows += `<tr><td style="padding:0 32px 20px;"><img src="${esc(b.url)}" width="536" alt="${esc(b.alt)}" style="display:block;width:100%;max-width:536px;height:auto;border:0;outline:none;text-decoration:none;border-radius:8px;"></td></tr>\n`;
    } else if (b.type === "btn") {
      if (isHttpUrl(b.url) && b.label.trim()) {
        const href = mapUrl(b.url, r.linkMap), bg = btnColor(b.color, r.sender.btn_color);
        rows += `<tr><td style="padding:4px 32px 24px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="${bg}" style="border-radius:8px;"><a href="${esc(href)}" target="_blank" style="display:inline-block;padding:13px 24px;font-family:${FONT};font-size:16px;font-weight:bold;line-height:1.2;color:${btnInk(bg)};text-decoration:none;border-radius:8px;">${esc(f(b.label))}</a></td></tr></table></td></tr>\n`;
        text.push(`${f(b.label)}: ${href}`);
      }
    } else if (b.type === "hr") {
      rows += `<tr><td style="padding:8px 32px 24px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="1" style="height:1px;line-height:1px;font-size:1px;background:#E3E5EC;">&nbsp;</td></tr></table></td></tr>\n`;
      text.push("-----");
    } else if (b.type === "sp") {
      rows += `<tr><td height="${b.size}" style="height:${b.size}px;line-height:${b.size}px;font-size:1px;">&nbsp;</td></tr>\n`;
    }
  }
  const info = [r.sender.company, r.sender.address, r.sender.contact].filter((x) => x && x.trim()).join(" · ");
  const foot = r.ad
    ? `${esc(r.ad.prefix)} ${esc(info)}<br>${esc(r.ad.consent)}<br>${esc(r.ad.pre)} <a href="${esc(r.unsubUrl)}" style="color:${SUB};text-decoration:underline;">${esc(r.unsubLabel)}</a>${esc(r.ad.tail)}${badge(r.sentByLabel)}`
    : `${info ? `${esc(info)}<br>` : ""}${esc(r.replyNote)} <a href="${esc(r.unsubUrl)}" style="color:${SUB};text-decoration:underline;">${esc(r.unsubLabel)}</a>${badge(r.sentByLabel)}`;
  const pre = esc(f(r.preheader));
  const html = `<!DOCTYPE html>\n<html lang="ko">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<meta name="x-apple-disable-message-reformatting">\n<meta name="color-scheme" content="light">\n<title>${esc(f(r.subject))}</title>\n</head>\n<body style="margin:0;padding:0;background:${PAGE};">\n<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${pre}&#8199;&#847;&#8199;&#847;</div>\n<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PAGE}"><tr><td align="center" style="padding:24px 12px;">\n<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFFFF" style="width:100%;max-width:600px;background:#FFFFFF;border-radius:10px;">\n<tr><td style="padding:28px 32px 12px;font-family:${FONT};font-size:14px;font-weight:bold;color:${INK};">${isHttpUrl(r.logo) ? `<img src="${esc(r.logo)}" height="32" alt="" style="height:32px;width:auto;max-width:160px;border:0;border-radius:8px;vertical-align:middle;margin-right:10px;">` : ""}${esc(r.brandName)}</td></tr>\n${rows}<tr><td style="padding:20px 32px 28px;border-top:1px solid #EEEFF3;font-family:${FONT};font-size:12px;line-height:1.6;color:${SUB};">${foot}</td></tr>\n</table>\n</td></tr></table>\n</body>\n</html>`;
  const plain = [...text, ...(r.ad ? [`${r.ad.prefix} ${info}`, r.ad.consent, `${r.ad.pre} ${r.unsubLabel}${r.ad.tail}`] : [info, r.replyNote]), `${r.unsubLabel}: ${r.unsubUrl}`].filter(Boolean).join("\n\n");
  return { html, text: plain };
}

// ---- 메일 표준 확인: 미리보기 아래에 보여 주는 목록. 코드와 숫자만 돌려주고 문구는 화면이 붙인다 ----
export type MailCheck = { code: "struct" | "forbidden" | "size" | "alt" | "imgEmpty" | "btnUrl" | "subject"; ok: boolean; kb?: number };
export const GMAIL_CLIP_KB = 102;
const FORBIDDEN = /<script|<form|<input|<iframe|<link\b|<style|@font-face|@import|display\s*:\s*(?:flex|grid|inline-flex|inline-grid)|background-image|background\s*:\s*url|url\(/i;
export function mailChecks(html: string, blocks: Block[], subject: string): MailCheck[] {
  const kb = new TextEncoder().encode(html).length / 1024;
  const out: MailCheck[] = [FORBIDDEN.test(html) ? { code: "forbidden", ok: false } : { code: "struct", ok: true }];
  out.push({ code: "size", ok: kb <= 90, kb: Math.round(kb * 10) / 10 });
  for (const b of blocks) {
    if (b.type === "img" && !b.url) { out.push({ code: "imgEmpty", ok: false }); break; }
  }
  if (blocks.some((b) => b.type === "img" && b.url && !b.alt.trim())) out.push({ code: "alt", ok: false });
  if (blocks.some((b) => b.type === "btn" && !isHttpsUrl(b.url))) out.push({ code: "btnUrl", ok: false });
  if (!subject.trim()) out.push({ code: "subject", ok: false });
  return out;
}

// 빈 제목, 빈 본문, 이미지 대체 텍스트 누락, 버튼 링크 오류, 보내는 사람 정보 누락 같은 보내기 전 확인. 코드만 돌려주고 문구는 화면이 붙인다
export type SendCheck = "purpose" | "subject" | "body" | "sender" | "alt" | "button" | "image";
export function preflight(subject: string, blocks: Block[], sender: Sender): SendCheck[] {
  const miss: SendCheck[] = [];
  if (!subject.trim()) miss.push("subject");
  if (!blocks.some((b) => (b.type === "ul" || b.type === "ol" ? b.items.some(hasText) : "runs" in b && hasText(b.runs)) || (b.type === "img" && !!b.url) || b.type === "btn")) miss.push("body");
  if (blocks.some((b) => b.type === "img" && !b.url)) miss.push("image");
  if (blocks.some((b) => b.type === "img" && b.url && !b.alt.trim())) miss.push("alt");
  if (blocks.some((b) => b.type === "btn" && (!isHttpsUrl(b.url) || !b.label.trim()))) miss.push("button");
  if (!(sender.company ?? "").trim() || !(sender.address ?? "").trim() || !(sender.contact ?? "").trim()) miss.push("sender");
  return miss;
}


// ---- 보내기 확인용 본문 감지(D12, D13) ----
const blockText = (b: Block): string => ("runs" in b ? b.runs.map((r) => r.text).join("") : "items" in b ? b.items.map((it) => it.map((r) => r.text).join("")).join(" ") : "label" in b ? b.label : "");
export const bodyText = (blocks: Block[]) => blocks.map(blockText).join("\n");
// 동의 요청: 동의를 청하는 말과 링크가 함께 있을 때. ponytail: 낱말 규칙이라 놓치거나 잘못 잡을 수 있다. 보낼 때 화면이 결과를 보여 주므로 작성자가 본문을 고쳐 다시 본다
const ASK = /동의[^.\n]{0,12}(주세요|부탁|해요|하세요|바랍니다)|(받으려면|하시려면|하려면)[^.\n]{0,12}동의|\bconsent\b/i;
export const hasConsentAsk = (blocks: Block[]) => ASK.test(bodyText(blocks)) && linkUrls(blocks).length > 0;
// 홍보로 보이는 말. 처음 걸린 낱말을 돌려준다
const PROMO = /할인 코드|할인|쿠폰|프로모션|특가|이벤트|세일|무료 체험|얼리버드|\bsale\b|\bcoupon\b|\bdiscount\b/i;
export const promoWord = (subject: string, blocks: Block[]): string | null => (`${subject}\n${bodyText(blocks)}`.match(PROMO)?.[0] ?? null);

// ---- 편집기 텍스트 블록 쪼개기와 합치기(Enter, Backspace, Delete). 화면 없이 시험할 수 있게 여기 둔다 ----
type IdBlock = Block & { id: string };
const TEXT_TYPES = ["p", "h1", "h2", "quote"];
const isTextBlock = (b: IdBlock | undefined): b is IdBlock & { runs: Run[] } => !!b && TEXT_TYPES.includes(b.type) && "runs" in b;
export const runsEmpty = (r: Run[]) => !r.some((x) => x.v || x.text);
// 이어 붙이면서 서식이 같은 이웃 조각은 하나로 합친다(치환자는 합치지 않는다)
export const joinRuns = (a: Run[], b: Run[]): Run[] => {
  const out = a.map((r) => ({ ...r }));
  for (const r of b) {
    const l = out[out.length - 1];
    if (l && !l.v && !r.v && l.b === r.b && l.i === r.i && l.href === r.href) l.text += r.text; else out.push({ ...r });
  }
  return out;
};
// 글자 수로 센 위치: 치환자와 줄바꿈은 1칸
export const runsUnits = (r: Run[]) => r.reduce((n, x) => n + (x.v ? 1 : x.text.length), 0);
export type EditResult = { blocks: IdBlock[]; focus: string; at: number | "end" | "start" };
// Enter: 커서 앞(before)과 뒤(after)의 글로 블록을 쪼갠다. 앞은 원래 종류, 뒤는 본문. 끝이면 빈 본문이 아래에, 맨 앞이면 빈 본문이 위에 생긴다
export function splitText(bs: IdBlock[], id: string, before: Run[], after: Run[], ids: [string, string]): EditResult | null {
  const i = bs.findIndex((x) => x.id === id), cur = bs[i];
  if (!isTextBlock(cur)) return null;
  const rest = [...bs.slice(i + 1)];
  if (runsEmpty(after)) return { blocks: [...bs.slice(0, i), { ...cur, runs: before } as IdBlock, { type: "p", runs: [], id: ids[1] }, ...rest], focus: ids[1], at: "end" };
  if (runsEmpty(before)) return { blocks: [...bs.slice(0, i), { type: "p", runs: [], id: ids[1] }, cur, ...rest], focus: cur.id, at: "start" };
  return { blocks: [...bs.slice(0, i), { ...cur, runs: before, id: ids[0] } as IdBlock, { type: "p", runs: after, id: ids[1] }, ...rest], focus: ids[1], at: "start" };
}
// Backspace(dir -1: 맨 앞) 또는 Delete(dir 1: 맨 끝): 이웃 텍스트 블록과 합친다. 앞쪽 블록의 종류를 남기고 커서는 붙인 경계에 둔다
export function mergeText(bs: IdBlock[], id: string, dir: -1 | 1, newId: string): EditResult | null {
  const i = bs.findIndex((x) => x.id === id), cur = bs[i], nb = bs[i + dir];
  if (!isTextBlock(cur) || !isTextBlock(nb)) return null;
  const [a, b, at] = dir < 0 ? [nb, cur, i - 1] : [cur, nb, i];
  const merged = { ...a, id: newId, runs: joinRuns(a.runs, b.runs) } as IdBlock;
  return { blocks: [...bs.slice(0, at), merged, ...bs.slice(at + 2)], focus: newId, at: runsUnits(a.runs) };
}

// 워크스페이스 공통 값이 이 사이트에게 남의 값인가. f 는 맨 처음 보내는 사람, v 는 인증 도메인을 가진 가장 이른 보내는 사람의 연결 사이트다. 사이트가 둘 이상일 때만 부른다. 발송과 설정 화면이 같이 쓴다
export const foreignValues = (f: string[], v: string[], widgetId: string) => !f.includes(widgetId) && (f.length > 0 || (v.length > 0 && !v.includes(widgetId)));
