import "server-only";

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// 메일 발송 저수준 함수. 알림 어댑터(email)와 확인 코드 메일이 쓴다.
export async function sendMail(p: { to: string; subject: string; html: string; text: string; from?: string; replyTo?: string }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY 가 없습니다");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: p.from ?? process.env.MAIL_FROM ?? "프루퍼 <noreply@no-reply.proofer.tech>",
      to: [p.to],
      reply_to: p.replyTo ?? process.env.MAIL_REPLY_TO ?? undefined,
      subject: p.subject,
      text: p.text,
      html: p.html,
    }),
  });
  if (!res.ok) throw new Error(`메일 발송 실패 ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as { id: string };
}

export const mailShell = (inner: string, brand: string) =>
  `<div style="font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo',sans-serif;font-size:15px;line-height:1.7;color:#0B1020;max-width:520px">${inner}<p style="margin:24px 0 0;color:#5B6172;font-size:13px">${esc(brand)}</p></div>`;
