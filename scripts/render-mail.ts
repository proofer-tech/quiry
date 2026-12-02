// 메일 4종 렌더 시험. 실행: npx -y tsx --conditions=react-server [--env-file=.env.local] scripts/render-mail.ts <출력폴더> [send]
// send 를 주면 시험 메일을 hsol@proofer.tech 로만 보낸다. 아니면 HTML 만 저장한다.
import { writeFileSync } from "node:fs";
import { emailAdapter } from "../src/lib/notify/adapters/email";

const out = process.argv[2] ?? "/tmp/mailr", send = process.argv[3] === "send";
const TO = "hsol@proofer.tech";
const real = globalThis.fetch;
let n = 0;
globalThis.fetch = (async (u: string, init: { body: string }) => {
  const b = JSON.parse(init.body);
  writeFileSync(`${out}/${n++}.html`, b.html); writeFileSync(`${out}/${n - 1}.txt`, `${b.subject}\n\n${b.text}`);
  if (send && b.to[0] === TO) return real(u, init as RequestInit);
  return new Response(JSON.stringify({ id: "x" }), { status: 200 });
}) as typeof fetch;
process.env.RESEND_API_KEY ??= "x"; process.env.SUPABASE_SECRET_KEY ??= "k";

const mail = { logo: null, site: "proofer.tech", favicon: null, startPath: "/consulting", firstQuestion: "다음 달 조직 진단을 받고 싶어요", assignee: null, contactId: "c1", contactEmail: "seoyeon@example.com", contactVerified: true };
const base = { id: "1", workspace_id: "w", conversation_id: "c", recipient_account_id: null, recipient_contact_id: null };
const now = new Date().toISOString();
import { sendMail, mailLayout, esc, facts } from "../src/lib/mail";
import { t, INTL_LOCALE } from "../src/lib/i18n";
import { slackBody, varsFor } from "../src/lib/notify/adapters/webhook";
for (const L of ["ko", "en"] as const) {
  console.log(L, (await emailAdapter.send({ ...base, type: "message.from_operator", audience: "contact", payload: { locale: L, workspace_name: "프루퍼", title: "", lines: ["a"], url: "https://quiry.vercel.app/x", mail,
    replies: [1, 2, 3, 4].map((i) => ({ name: i === 4 ? "프루퍼 (상담 봇)" : "이지원", at: now, ai: i === 4, body: `자료 확인했습니다 ${i}. 내일 오전까지 일정안을 정리해서 보내 드릴게요.` })) } }, { email: TO }, {})).status);
  console.log(L, (await emailAdapter.send({ ...base, type: "conversation.opened", audience: "operator", payload: { locale: L, workspace_name: "프루퍼 주식회사", title: "", lines: ["안녕하세요. 다음 달 조직 진단을 받고 싶은데 12월 둘째 주에 시작할 수 있을까요?"], url: "https://quiry.vercel.app/x", contact_label: "김서연", is_new: true, mail, times: [now], settings_url: "https://quiry.vercel.app/console/x/settings/me/notifications" } }, { email: TO }, {})).status);
  console.log(L, (await emailAdapter.send({ ...base, type: "message.from_contact", audience: "operator", payload: { locale: L, workspace_name: "프루퍼 주식회사", title: "", lines: ["추가로 여쭙니다"], url: "https://quiry.vercel.app/x", contact_label: "김서연", is_new: false, mail, times: [now] } }, { email: TO }, {})).status);
  

  // 확인 코드 메일과 초대 메일은 DB 가 필요한 서버 코드 안에 있어, 같은 사전 키와 레이아웃으로 같은 모양을 만들어 보낸다
  const code = "123456";
  await sendMail({ to: TO, locale: L, subject: t(L, "mail.verifyCode.subject", { workspace: "프루퍼", code }), text: `${t(L, "mail.verifyCode.textCode", { code })}\n${t(L, "mail.verifyCode.instruction")}`,
    html: mailLayout({ brand: { name: "프루퍼" }, preheader: t(L, "mail.verifyCode.preheader"), title: t(L, "mail.verifyCode.title"), body: `<p>${esc(t(L, "mail.verifyCode.instruction"))} ${code}</p>`, footNote: t(L, "mail.verifyCode.footNote"), sentBy: true }, L) });
  const exp = new Date(Date.now() + 14 * 86400_000).toLocaleDateString(INTL_LOCALE[L], { month: "long", day: "numeric", timeZone: "Asia/Seoul" });
  await sendMail({ to: TO, locale: L, subject: t(L, "mail.invite.subject", { inviter: "이지원", workspace: "프루퍼" }), text: t(L, "mail.invite.body", { inviter: "이지원" }),
    html: mailLayout({ brand: { name: "프루퍼" }, preheader: t(L, "mail.invite.preheader"), title: t(L, "mail.invite.title", { workspace: "프루퍼" }),
      body: `<p>${esc(t(L, "mail.invite.body", { inviter: "이지원" }))}</p>${facts([[t(L, "mail.invite.fact.expires"), exp]])}`, hint: t(L, "mail.invite.hint", { date: exp }),
      button: { label: t(L, "mail.invite.button"), url: "https://quiry.vercel.app/login" }, footNote: t(L, "mail.invite.footNote") }, L) });
  // Slack 미리 보기(웹훅 기본 프리셋, 워크스페이스 소유자 언어)
  const nn = { id: "1", workspace_id: "w", type: "conversation.opened", audience: "operator", conversation_id: "c", recipient_account_id: null, recipient_contact_id: null, payload: { workspace_name: "프루퍼", locale: L, title: "", lines: ["hello"], url: "https://x.test", page_url: "https://proofer.tech/a" } } as never;
  console.log(L, "slack:", JSON.stringify(slackBody(varsFor(nn, { contact: { name: "김서연" }, includeContact: true }))));
}
