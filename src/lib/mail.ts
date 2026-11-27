import "server-only";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// 운영자 답장을 방문자에게 메일로 보낸다. 방문자가 위젯을 닫았을 때만 부른다.
export async function sendReplyMail(p: { to: string; name: string | null; body: string; publicToken: string }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY 가 없습니다");
  const base = process.env.PUBLIC_BASE_URL ?? "https://quiry.vercel.app";
  const link = `${base}/c/${p.publicToken}`;
  const text = `${p.body}\n\n이어서 문의하시려면 아래 링크에서 답장해 주세요.\n${link}\n\n프루퍼 주식회사`;
  const html = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo',sans-serif;font-size:15px;line-height:1.7;color:#111">
<p style="white-space:pre-wrap;margin:0 0 20px">${esc(p.body)}</p>
<p style="margin:0 0 20px"><a href="${link}" style="display:inline-block;padding:10px 16px;background:#111;color:#fff;border-radius:8px;text-decoration:none">대화 이어가기</a></p>
<p style="margin:0;color:#666;font-size:13px">프루퍼 주식회사</p></div>`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.MAIL_FROM ?? "프루퍼 <noreply@no-reply.proofer.tech>",
      to: [p.to],
      reply_to: process.env.MAIL_REPLY_TO ?? "info@proofer.tech",
      subject: "[프루퍼] 문의하신 내용에 답변드립니다",
      text,
      html,
    }),
  });
  if (!res.ok) throw new Error(`메일 발송 실패 ${res.status}: ${await res.text()}`);
}
