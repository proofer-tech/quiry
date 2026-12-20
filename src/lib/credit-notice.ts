import { mailLayout, quiryBrand, sendMail } from "./mail";
import { baseUrl } from "./base-url";

// 워크스페이스 소유자에게 가는 크레딧과 약관 고지 메일 4종. 시스템 메일이라 크레딧은 0 이다.
// CREDIT_NOTICE_MAIL_ENABLED=1 일 때만 나간다. 기본은 꺼 둔다(고객 고지 전). 꺼져 있으면 sendMail 을 부르지 않는다.
export const noticeMailOn = () => process.env.CREDIT_NOTICE_MAIL_ENABLED === "1";

export type CreditNotice =
  | { kind: "credit_80" }
  | { kind: "credit_100" }
  | { kind: "batch_ahead"; count: number; credits: number; balance: number; on: string } // on: 'M월 D일' 같은 사람이 읽는 날짜
  | { kind: "terms_30d"; effectiveOn: string; summary: string; termsUrl: string };

const num = (n: number) => n.toLocaleString("ko-KR");

export function creditNoticeMail(ws: string, n: CreditNotice): { subject: string; title: string; paragraphs: string[]; button: { label: string; url: string } } {
  const plan = `${baseUrl()}/settings/plan`;
  switch (n.kind) {
    case "credit_80": return {
      subject: `${ws}: 이번 달 크레딧을 80% 썼어요`, title: "이번 달 크레딧을 80% 썼어요",
      paragraphs: ["남은 크레딧이 20% 아래예요.", "모자라기 전에 충전하거나 플랜을 확인해 주세요."],
      button: { label: "크레딧 확인", url: plan },
    };
    case "credit_100": return {
      subject: `${ws}: 이번 달 크레딧을 다 썼어요`, title: "이번 달 크레딧을 다 썼어요",
      paragraphs: ["그 뒤로 온 새 문의, 설문 응답, 동의 기록은 빠짐없이 받아 두지만 크레딧이 채워질 때까지 잠겨요.", "충전하거나 다음 달 1일 0시에 크레딧이 다시 채워지면 바로 열려요."],
      button: { label: "충전하기", url: plan },
    };
    case "batch_ahead": {
      const short = n.credits > n.balance;
      return {
        subject: `${ws}: 3일 뒤 ${n.on}에 크레딧 ${num(n.credits)}이 빠져나가요`, title: `3일 뒤 크레딧 ${num(n.credits)}이 빠져나가요`,
        paragraphs: [
          `${n.on}에 메일 ${num(n.count)}통이 자동으로 나가요. 크레딧 ${num(n.credits)}이 한꺼번에 빠져요. 지금 잔액은 ${num(n.balance)}이에요.`,
          short ? "잔액이 모자라 일부는 나가지 못해요. 그 전에 충전해 주세요." : "남은 크레딧의 20%를 넘는 양이에요.",
        ],
        button: { label: short ? "충전하기" : "크레딧 확인", url: plan },
      };
    }
    case "terms_30d": return {
      subject: `quiry 약관이 ${n.effectiveOn}에 바뀌어요`, title: `약관이 ${n.effectiveOn}에 바뀌어요`,
      paragraphs: [n.summary, "시행 30일 전에 미리 알려 드려요. 바뀐 내용을 확인해 주세요."],
      button: { label: "약관 보기", url: n.termsUrl },
    };
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function renderCreditNotice(ws: string, n: CreditNotice) {
  const m = creditNoticeMail(ws, n);
  const html = mailLayout({
    brand: quiryBrand(), preheader: m.paragraphs[0], title: m.title,
    body: m.paragraphs.map((p) => `<p style="margin:0 0 8px">${esc(p)}</p>`).join(""),
    button: m.button, footNote: `${ws} 소유자에게 보내는 안내예요.`,
  });
  return { subject: m.subject, html, text: `${m.title}\n\n${m.paragraphs.join("\n")}\n\n${m.button.url}` };
}

// 꺼져 있으면 보내지 않고 false. send 는 시험에서 바꿔 끼운다.
export async function sendCreditNotice(
  p: { to: string; ws: string; workspaceId?: string; notice: CreditNotice },
  send: typeof sendMail = sendMail,
): Promise<boolean> {
  if (!noticeMailOn()) return false;
  await send({ to: p.to, ...renderCreditNotice(p.ws, p.notice), workspaceId: p.workspaceId });
  return true;
}
