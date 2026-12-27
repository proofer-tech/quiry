import { mailLayout, quiryBrand, sendMail } from "./mail";
import { baseUrl } from "./base-url";
import { INTL_LOCALE, t, tn, type Locale } from "./i18n";

// 워크스페이스 소유자에게 가는 크레딧과 약관 고지 메일 4종. 시스템 메일이라 크레딧은 0 이다.
// CREDIT_NOTICE_MAIL_ENABLED=1 일 때만 나간다. 기본은 꺼 둔다(고객 고지 전). 꺼져 있으면 sendMail 을 부르지 않는다.
export const noticeMailOn = () => process.env.CREDIT_NOTICE_MAIL_ENABLED === "1";

export type CreditNotice =
  | { kind: "credit_80" }
  | { kind: "credit_100" }
  | { kind: "batch_ahead"; count: number; credits: number; balance: number; on: string } // on: 'YYYY-MM-DD'
  | { kind: "terms_30d"; effectiveOn: string; summary: string; termsUrl: string }; // effectiveOn: 'YYYY-MM-DD', summary 는 받는 사람 언어로 넘긴다

// 날짜만 있는 값이라 UTC 로 읽어 UTC 로 적는다(하루가 밀리지 않게)
const day = (L: Locale, iso: string, year?: "numeric") => new Intl.DateTimeFormat(INTL_LOCALE[L], { year, month: "long", day: "numeric", timeZone: "UTC" }).format(new Date(iso));

export function creditNoticeMail(ws: string, n: CreditNotice, L: Locale = "ko"): { subject: string; title: string; paragraphs: string[]; button: { label: string; url: string } } {
  const plan = `${baseUrl()}/settings/plan`;
  const s = (key: string, vars?: Record<string, string>) => t(L, `mail.credit.${key}`, vars);
  const num = (v: number) => v.toLocaleString(INTL_LOCALE[L]);
  switch (n.kind) {
    case "credit_80": return {
      subject: `${ws}: ${s("credit80.title")}`, title: s("credit80.title"),
      paragraphs: [s("credit80.left"), s("credit80.hint")],
      button: { label: s("check"), url: plan },
    };
    case "credit_100": return {
      subject: `${ws}: ${s("credit100.title")}`, title: s("credit100.title"),
      paragraphs: [s("credit100.locked"), s("credit100.unlock")],
      button: { label: s("topUp"), url: plan },
    };
    case "batch_ahead": {
      const short = n.credits > n.balance;
      const v = { on: day(L, n.on), credits: num(n.credits), balance: num(n.balance), total: num(n.count) };
      return {
        subject: `${ws}: ${s("batch.subject", v)}`, title: s("batch.title", v),
        paragraphs: [tn(L, "mail.credit.batch.body", n.count, v), s(short ? "batch.short" : "batch.large")],
        button: { label: s(short ? "topUp" : "check"), url: plan },
      };
    }
    case "terms_30d": {
      const v = { date: day(L, n.effectiveOn, "numeric") };
      return {
        subject: s("terms.subject", v), title: s("terms.title", v),
        paragraphs: [n.summary, s("terms.notice")],
        button: { label: s("terms.button"), url: n.termsUrl },
      };
    }
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function renderCreditNotice(ws: string, n: CreditNotice, L: Locale = "ko") {
  const m = creditNoticeMail(ws, n, L);
  const html = mailLayout({
    brand: quiryBrand(), preheader: m.paragraphs[0], title: m.title,
    body: m.paragraphs.map((p) => `<p style="margin:0 0 8px">${esc(p)}</p>`).join(""),
    button: m.button, footNote: t(L, "mail.credit.footNote", { ws }),
  }, L);
  return { subject: m.subject, html, text: `${m.title}\n\n${m.paragraphs.join("\n")}\n\n${m.button.url}` };
}

// 꺼져 있으면 보내지 않고 false. send 는 시험에서 바꿔 끼운다.
export async function sendCreditNotice(
  p: { to: string; ws: string; locale?: Locale; workspaceId?: string; notice: CreditNotice },
  send: typeof sendMail = sendMail,
): Promise<boolean> {
  if (!noticeMailOn()) return false;
  await send({ to: p.to, ...renderCreditNotice(p.ws, p.notice, p.locale), workspaceId: p.workspaceId });
  return true;
}
