import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { db, rpc } from "./db";
import { DEFAULT_LOCALE, INTL_LOCALE, t, type Locale } from "./i18n";
import { baseUrl } from "@/lib/base-url";
import { PROVIDERS } from "./send-data";

export const esc = (s: string) =>
  s.replace(/[&<>\x22\x27]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

type MailIn = { to: string; subject: string; html: string; text: string; from?: string; replyTo?: string; locale?: Locale; workspaceId?: string };
// 시스템 메일(로그인 링크, 초대, 문의 알림)은 SES quiry-system tenant 로 나간다. 고객사 tenant(ws-*)와 섞이지 않는다.
export const SYSTEM_TENANT = () => process.env.SES_SYSTEM_TENANT || "quiry-system";

// 메일 발송 저수준 함수. 알림 어댑터(email)와 확인 코드 메일이 쓴다.
// workspaceId: 그 워크스페이스 때문에 나간 메일이면 넘긴다. 보내기에 성공하면 월별 사용량(mail_usage)에 1을 더한다(운영 알림 기준, src/lib/usage.ts).
export async function sendMail(p: MailIn) {
  const r = await PROVIDERS.ses({
    to: p.to, subject: p.subject, html: p.html, text: p.text, replyTo: p.replyTo || undefined, // 사이트나 워크스페이스에 값이 있을 때만. env 로 채우지 않는다
    from: p.from ?? `${t(p.locale ?? DEFAULT_LOCALE, "mail.shell.fromName")} <noreply@send.quiry.me>`, tenant: SYSTEM_TENANT(),
  });
  // 집계 실패는 발송을 실패로 만들지 않는다(마이그레이션 20261201090000 전에도 메일은 나간다)
  if (p.workspaceId) await rpc("mail_usage_bump", { p_ws: p.workspaceId }).catch(() => null);
  return r;
}

// 이전 경로(Resend). 되돌릴 때 sendMail 이 이 함수를 부르게 하면 된다.
export async function sendMailResend(p: MailIn) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error(t(DEFAULT_LOCALE, "mail.error.noApiKey"));
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: p.from ?? process.env.MAIL_FROM ?? `${t(p.locale ?? DEFAULT_LOCALE, "mail.shell.fromName")} <noreply@no-reply.proofer.tech>`,
      to: [p.to],
      reply_to: p.replyTo || undefined,
      subject: p.subject,
      text: p.text,
      html: p.html,
    }),
  });
  if (!res.ok) throw new Error(t(DEFAULT_LOCALE, "mail.error.sendFailed", { status: res.status, detail: (await res.text()).slice(0, 200) }));
  if (p.workspaceId) await rpc("mail_usage_bump", { p_ws: p.workspaceId }).catch(() => null);
  return (await res.json()) as { id: string };
}

const BASE = baseUrl;
const FONT = "-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif";
const C = { p: "#344FE0", ps: "#EEF2FF", ph: "#0020B6", ink: "#0B1020", sub: "#5B6172", line: "#E9EBF2", soft: "#F6F7FA", page: "#F1F2F6" };

// 메일 호환용 표 레이아웃. 폭 600px, 인라인 스타일, 배경색 명시(다크 모드에서 글자가 사라지지 않게)
export type Brand = { name: string; logo?: string | null };
// sentBy: 고객에게 가는 메일만 true(푸터에 "{brand}로 보냄")
export type MailParts = {
  brand: Brand; preheader: string; headRight?: string; title: string; body: string;
  hint?: string; button?: { label: string; url: string };
  footNote: string; footLink?: { label: string; url: string }; sentBy?: boolean;
  hideBrand?: boolean; // Partner 워크스페이스: 푸터의 quiry 표시를 뺀다
};

const logoBox = (b: Brand) => b.logo
  ? `<img src="${esc(b.logo)}" alt="${esc(b.name)}" width="32" height="32" style="display:block;width:32px;height:32px;border-radius:8px;border:0;background:#fff">`
  : `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td width="32" height="32" align="center" valign="middle" style="width:32px;height:32px;border-radius:8px;background:${C.p};color:#fff;font-size:14px;font-weight:700;line-height:32px">${esc([...b.name][0] ?? "q")}</td></tr></table>`;

export const qmark = () => `<img src="${BASE()}/brand/favicon-32.png" alt="" width="16" height="16" style="display:block;width:16px;height:16px;border:0">`;

export function mailLayout(m: MailParts, locale: Locale = "ko") {
  const btn = m.button
    ? `<a href="${esc(m.button.url)}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:${C.p};color:#ffffff;font-size:15px;text-decoration:none">${esc(m.button.label)}</a>` : "";
  const footBar = m.hint || btn
    ? `<tr><td style="padding:12px 20px;border-top:1px solid ${C.line};background:${C.soft}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="font-size:13px;color:${C.sub};font-family:${FONT}">${m.hint ?? ""}</td><td align="right">${btn}</td></tr></table></td></tr>` : "";
  const card = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${C.line};border-radius:12px;background:#ffffff"><tr><td style="padding:20px">${m.body}</td></tr>${footBar}</table>`;
  const link = m.footLink ? `<td align="right" style="font-size:12.5px"><a href="${esc(m.footLink.url)}" style="color:${C.sub};text-decoration:underline">${esc(m.footLink.label)}</a></td>` : "";
  return `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light only"><title>${esc(m.title)}</title></head>
<body style="margin:0;padding:0;background:${C.page}"><div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.page}">${esc(m.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${C.page}" style="background:${C.page}"><tr><td align="center" style="padding:24px 12px;font-family:${FONT};color:${C.ink};font-size:15px;line-height:1.6">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="width:100%;max-width:600px;background:#ffffff;border:1px solid ${C.line};border-radius:12px">
<tr><td style="padding:20px 32px;border-bottom:1px solid ${C.line}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td width="42" valign="middle">${logoBox(m.brand)}</td><td valign="middle" style="font-size:15px;font-weight:700;color:${C.ink};font-family:${FONT}">${esc(m.brand.name)}</td>${m.headRight ? `<td align="right" valign="middle" style="font-size:13px;color:${C.sub}">${esc(m.headRight)}</td>` : ""}</tr></table></td></tr>
<tr><td style="padding:32px"><h1 style="margin:0 0 20px;font-size:22px;font-weight:700;letter-spacing:-0.02em;line-height:1.4;color:${C.ink}">${esc(m.title)}</h1>${card}</td></tr>
<tr><td style="padding:20px 32px;border-top:1px solid ${C.line};background:${C.soft};font-size:12.5px;line-height:1.6;color:${C.sub};border-radius:0 0 12px 12px"><p style="margin:0 0 6px">${esc(m.footNote)}</p>${m.hideBrand ? (link ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${link}</tr></table>` : "") : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td width="22">${qmark()}</td><td>${esc(m.sentBy ? t(locale, "mail.shell.sentBy", { brand: "quiry" }) : "quiry")}</td>${link}</tr></table>`}</td></tr>
</table></td></tr></table></body></html>`;
}

export const avatarMailUrl = (accountId: string) => `${BASE()}/api/avatar/${accountId}.png`;
// avatar 가 있으면 운영자 사진(32px 원), 없으면 이름 첫 글자
export const bubble = (name: string, time: string, body: string, blue = false, avatar?: string | null, letter?: string | null, aiLabel?: string | null) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 12px"><tr><td width="42" valign="top"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td width="32" height="32" align="center" valign="middle" style="width:32px;height:32px;border-radius:16px;background:${C.ps};color:${C.ph};font-size:13px">${avatar ? `<img src="${esc(avatar)}" alt="" width="32" height="32" style="display:block;width:32px;height:32px;border:0;border-radius:16px">` : esc([...(letter ?? name)][0] ?? "?")}</td></tr></table></td><td valign="top"><div style="font-size:13px;color:${C.sub};margin:0 0 4px"><span style="color:${C.ink}">${esc(name)}</span> ${aiLabel ? `<span style="display:inline-block;padding:1px 6px;border:1px solid ${C.line};border-radius:4px;background:${C.soft};font-size:11px;line-height:16px">${esc(aiLabel)}</span> ` : ""}${esc(time)}</div><div style="padding:12px 16px;border-radius:4px 12px 12px 12px;background:${blue ? C.p : C.soft};color:${blue ? "#ffffff" : C.ink};font-size:15px;line-height:1.65;white-space:pre-wrap">${esc(body)}</div></td></tr></table>`;

export const facts = (rows: [string, string][]) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${C.line};margin-top:4px"><tr><td style="padding-top:16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px">${rows.map(([k, v]) => `<tr><td width="96" valign="top" style="padding:3px 12px 3px 0;color:${C.sub}">${esc(k)}</td><td valign="top" style="padding:3px 0">${v}</td></tr>`).join("")}</table></td></tr></table>`;

export const timeKo = (iso: string, locale: Locale = "ko") => new Date(iso).toLocaleTimeString(INTL_LOCALE[locale], { hour: "numeric", minute: "2-digit", timeZone: "Asia/Seoul" });

// 서명된 알림 끄기 토큰(HMAC, 30일). 대상은 고객 연락처의 메일 값이다.
const tokenKey = () => process.env.SUPABASE_SECRET_KEY ?? "";
const sign = (b: string) => createHmac("sha256", tokenKey()).update(b).digest("base64url");
export function muteToken(contactId: string, email: string, now = Date.now()) {
  const b = Buffer.from(JSON.stringify({ c: contactId, e: email, x: now + 30 * 86400_000 })).toString("base64url");
  return `${b}.${sign(b)}`;
}
export function readMuteToken(t: string, now = Date.now()): { c: string; e: string } | null {
  const [b, sig] = t.split(".");
  if (!b || !sig || !tokenKey()) return null;
  const want = Buffer.from(sign(b)), got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const v = JSON.parse(Buffer.from(b, "base64url").toString());
    return typeof v.c === "string" && typeof v.e === "string" && v.x > now ? { c: v.c, e: v.e } : null;
  } catch { return null; }
}
export const faviconUrl = (widgetId: string | null | undefined) => (widgetId ? `${BASE()}/api/favicon/${widgetId}` : null);

// 알림 메일에 필요한 워크스페이스 로고와 대화 맥락. 어댑터가 payload.mail 로 받는다.
export type MailCtx = {
  logo: string | null; site: string; favicon: string | null; startPath: string; firstQuestion: string;
  assignee: string | null; contactId: string | null; contactEmail: string | null; contactVerified: boolean;
};
export async function loadMailCtx(wsId: string, convId: string): Promise<MailCtx> {
  const [{ data: ws }, { data: conv }] = await Promise.all([
    db().from("workspaces").select("theme").eq("id", wsId).maybeSingle(),
    db().from("conversations").select("widget_id,page_url,contact_id,assignee_account_id").eq("id", convId).maybeSingle(),
  ]);
  const c = conv as { widget_id: string | null; page_url: string | null; contact_id: string; assignee_account_id: string | null } | null;
  const logo = ((ws as { theme?: { logo?: { light?: string | null } } } | null)?.theme?.logo?.light) ?? null;
  const [w, first, a, ids] = await Promise.all([
    c?.widget_id ? db().from("widgets").select("name,favicon_origin,favicon_png,favicon_url,allowed_origins").eq("id", c.widget_id).maybeSingle() : Promise.resolve({ data: null }),
    db().from("messages").select("body").eq("conversation_id", convId).eq("sender_type", "contact").eq("kind", "message").order("created_at").limit(1).maybeSingle(),
    c?.assignee_account_id ? db().from("accounts").select("name,email").eq("id", c.assignee_account_id).maybeSingle() : Promise.resolve({ data: null }),
    c ? db().from("contact_identities").select("value,verified_at").eq("contact_id", c.contact_id).eq("kind", "email").limit(1) : Promise.resolve({ data: null }),
  ]);
  const wd = w.data as { name: string; favicon_origin: string | null; favicon_png: string | null; favicon_url: string | null; allowed_origins: string[] } | null;
  let host = "", path = "";
  try { const u = new URL(c?.page_url ?? ""); host = u.host; path = u.pathname; } catch { /* 페이지 주소 없음 */ }
  const acc = a.data as { name: string | null; email: string } | null;
  const id = (ids.data as { value: string; verified_at: string | null }[] | null)?.[0];
  return {
    logo, site: host || wd?.favicon_origin?.replace(/^https?:\/\//, "") || wd?.allowed_origins?.[0]?.replace(/^https?:\/\//, "") || wd?.name || "",
    favicon: wd?.favicon_url || wd?.favicon_png ? faviconUrl(c?.widget_id) : null, startPath: path || "-",
    firstQuestion: String((first.data as { body?: string } | null)?.body ?? "").slice(0, 200),
    assignee: acc ? (acc.name ?? acc.email) : null, contactId: c?.contact_id ?? null,
    contactEmail: id?.value ?? null, contactVerified: !!id?.verified_at,
  };
}
