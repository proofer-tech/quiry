// quiry 센드 메일 본문: 블록 정리와 메일 HTML 만들기. 서버와 미리보기 화면이 같은 함수를 쓴다(의존성 없음).
// 블록: heading(제목), text(본문), image(이미지), button(버튼), divider(구분선). 본문 안의 {이름} 은 받는 사람 이름으로 바뀐다.

export type Block =
  | { type: "heading"; text: string }
  | { type: "text"; text: string }
  | { type: "image"; url: string; alt?: string }
  | { type: "button"; label: string; url: string }
  | { type: "divider" };

export const MAX_BLOCKS = 60;
export const MAX_TEXT = 8000;
const URL_RE = /^https?:\/\/[^\s<>\x22\x27]+$/i;

export const isHttpUrl = (u: unknown): u is string => typeof u === "string" && u.length <= 2000 && URL_RE.test(u);

// 저장 전에 들어온 값을 믿지 않고 모양을 맞춘다: 알 수 없는 종류와 http(s) 아닌 주소는 버린다
export function cleanBlocks(input: unknown): Block[] {
  if (!Array.isArray(input)) return [];
  const out: Block[] = [];
  for (const b of input.slice(0, MAX_BLOCKS)) {
    if (!b || typeof b !== "object") continue;
    const o = b as Record<string, unknown>;
    const s = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
    if (o.type === "heading") out.push({ type: "heading", text: s(o.text, 200) });
    else if (o.type === "text") out.push({ type: "text", text: s(o.text, MAX_TEXT) });
    else if (o.type === "image" && isHttpUrl(o.url)) out.push({ type: "image", url: o.url, alt: s(o.alt, 200) });
    else if (o.type === "button" && (o.url === "" || isHttpUrl(o.url))) out.push({ type: "button", label: s(o.label, 60), url: typeof o.url === "string" ? o.url : "" });
    else if (o.type === "divider") out.push({ type: "divider" });
  }
  return out;
}

const URL_IN_TEXT = /https?:\/\/[^\s<>\x22\x27]+/g;
const trimUrl = (u: string) => u.replace(/[.,)\]!?]+$/, "");
// 본문에 들어 있는 모든 주소(버튼 주소와 글 속 주소). 링크가 켜져 있으면 이 주소들을 quiry 링크로 바꾼다
export function linkUrls(blocks: Block[]): string[] {
  const set = new Set<string>();
  for (const b of blocks) {
    if (b.type === "button" && isHttpUrl(b.url)) set.add(b.url);
    if (b.type === "text") for (const m of b.text.match(URL_IN_TEXT) ?? []) set.add(trimUrl(m));
  }
  return [...set];
}

export const esc = (s: string) => s.replace(/[&<>\x22\x27]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// 본문의 {이름}(\uC774\uB984) 자리표시자. 코드에는 한글 리터럴을 쓰지 않는다
export const NAME_TOKEN = /\{(?:\uC774\uB984|name)\}/g;
export const fillName = (s: string, name: string | null | undefined, fallback: string) => s.replace(NAME_TOKEN, (name ?? "").trim() || fallback);

export type Sender = { company?: string; address?: string; contact?: string; from_name?: string; reply_to?: string };
export type RenderInput = {
  subject: string; preheader: string; blocks: Block[];
  name: string | null; // 받는 사람 이름
  nameFallback: string; // 이름이 없을 때 {이름} 자리에 넣는 말
  sender: Sender; brandName: string;
  unsubUrl: string; replyNote: string; unsubLabel: string; sentByLabel: string | null; // sentByLabel 이 null 이면 quiry 표시를 뺀다(Partner)
  linkMap?: Record<string, string>; // 본문 주소 -> quiry 링크 주소
  accent?: string; // 버튼 색. 없으면 서비스 색
};

const FONT = "-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif";
const C = { ink: "#0B1020", sub: "#5B6172", line: "#E9EBF2", soft: "#F6F7FA", page: "#F1F2F6" };

const mapUrl = (u: string, m?: Record<string, string>) => m?.[u] ?? u;
const paragraph = (text: string, m?: Record<string, string>) =>
  esc(text).replace(/https?:\/\/[^\s<>]+/g, (u) => {
    const raw = u.replace(/&amp;/g, "&"), clean = trimUrl(raw), tail = raw.slice(clean.length);
    return `<a href="${esc(mapUrl(clean, m))}" style="color:#344FE0;text-decoration:underline">${esc(clean)}</a>${esc(tail)}`;
  }).replace(/\n/g, "<br>");

export function renderMail(r: RenderInput): { html: string; text: string } {
  const accent = /^#[0-9a-fA-F]{6}$/.test(r.accent ?? "") ? r.accent! : "#C2410C";
  const f = (s: string) => fillName(s, r.name, r.nameFallback);
  const html: string[] = [], text: string[] = [];
  for (const b of r.blocks) {
    if (b.type === "heading" && b.text.trim()) {
      html.push(`<h2 style="margin:24px 0 8px;font-size:18px;line-height:1.4;color:${C.ink}">${esc(f(b.text))}</h2>`);
      text.push(f(b.text));
    } else if (b.type === "text" && b.text.trim()) {
      html.push(`<p style="margin:0 0 16px;font-size:15px;line-height:1.7;color:${C.ink}">${paragraph(f(b.text), r.linkMap)}</p>`);
      text.push(f(b.text).replace(URL_IN_TEXT, (u) => { const c = trimUrl(u); return mapUrl(c, r.linkMap) + u.slice(c.length); }));
    } else if (b.type === "image") {
      html.push(`<p style="margin:0 0 16px"><img src="${esc(b.url)}" alt="${esc(b.alt ?? "")}" style="display:block;max-width:100%;height:auto;border:0;border-radius:8px"></p>`);
    } else if (b.type === "button" && isHttpUrl(b.url) && b.label.trim()) {
      const href = mapUrl(b.url, r.linkMap);
      html.push(`<p style="margin:8px 0 20px"><a href="${esc(href)}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:${accent};color:#ffffff;font-size:15px;text-decoration:none">${esc(f(b.label))}</a></p>`);
      text.push(`${f(b.label)}: ${href}`);
    } else if (b.type === "divider") {
      html.push(`<hr style="border:0;border-top:1px solid ${C.line};margin:20px 0">`);
      text.push("-----");
    }
  }
  const info = [r.sender.company, r.sender.address, r.sender.contact].filter((x) => x && x.trim()).join(" · ");
  const foot = [
    info ? `<p style="margin:0 0 6px">${esc(info)}</p>` : "",
    `<p style="margin:0 0 6px">${esc(r.replyNote)}</p>`,
    `<p style="margin:0"><a href="${esc(r.unsubUrl)}" style="color:${C.sub};text-decoration:underline">${esc(r.unsubLabel)}</a>${r.sentByLabel ? ` · ${esc(r.sentByLabel)}` : ""}</p>`,
  ].join("");
  const out = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light only"><title>${esc(f(r.subject))}</title></head>
<body style="margin:0;padding:0;background:${C.page}"><div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.page}">${esc(f(r.preheader))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${C.page}" style="background:${C.page}"><tr><td align="center" style="padding:24px 12px;font-family:${FONT};color:${C.ink}">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="width:100%;max-width:600px;background:#ffffff;border:1px solid ${C.line};border-radius:12px">
<tr><td style="padding:20px 32px;border-bottom:1px solid ${C.line};font-size:15px;font-weight:700">${esc(r.brandName)}</td></tr>
<tr><td style="padding:28px 32px 12px">${html.join("")}</td></tr>
<tr><td style="padding:20px 32px;border-top:1px solid ${C.line};background:${C.soft};border-radius:0 0 12px 12px;font-size:12.5px;line-height:1.6;color:${C.sub}">${foot}</td></tr>
</table></td></tr></table></body></html>`;
  const plain = [...text, info, r.replyNote, `${r.unsubLabel}: ${r.unsubUrl}`].filter(Boolean).join("\n\n");
  return { html: out, text: plain };
}

// 빈 제목, 빈 본문, 보내는 사람 정보 누락 같은 보내기 전 확인. 코드만 돌려주고 문구는 화면이 붙인다
export type SendCheck = "subject" | "body" | "sender";
export function preflight(subject: string, blocks: Block[], sender: Sender): SendCheck[] {
  const miss: SendCheck[] = [];
  if (!subject.trim()) miss.push("subject");
  if (!blocks.some((b) => ((b.type === "text" || b.type === "heading") && b.text.trim()) || b.type === "image" || b.type === "button")) miss.push("body");
  if (!(sender.company ?? "").trim() || !(sender.address ?? "").trim() || !(sender.contact ?? "").trim()) miss.push("sender");
  return miss;
}
