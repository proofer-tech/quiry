// 메일 종류별 From 주소 시험(db 와 SES 를 가짜로). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-mail-from.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const sent: any[] = [];
const fake = (name: string, exports: unknown) => { const p = require.resolve(name); require(name); require.cache[p]!.exports = exports; };
fake("@aws-sdk/client-sesv2", {
  SESv2Client: class { send = async (c: { input: any }) => { sent.push(c.input); return { MessageId: "m" }; }; },
  SendEmailCommand: class { constructor(public input: any) {} },
});
fake("@vercel/oidc-aws-credentials-provider", { awsCredentialsProvider: () => async () => ({}) });
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
const q: any = { select: () => q, insert: () => q, eq: () => q, gte: () => Promise.resolve({ count: 0 }), single: () => Promise.resolve({ data: { id: "v1" }, error: null }), maybeSingle: () => Promise.resolve({ data: null, error: null }) };
require.cache[dbPath]!.exports = { ...require.cache[dbPath]!.exports, db: () => ({ from: () => q }), must: (r: any) => r.data, rpc: async (n: string) => (n === "cmd_send_delivery_open" ? "d1" : null) };
// 운영 MAIL_FROM 이 무엇이든 문의 메일의 주소는 바뀌지 않는다
process.env.MAIL_FROM = "other <noreply@other.example>";
delete process.env.ACCOUNT_MAIL_FROM;
process.env.SES_CONFIGURATION_SET = "cfg1"; process.env.SES_SYSTEM_TENANT = "quiry-system"; process.env.QUIRY_LINK_SECRET = "s";
require("../src/lib/notify/core"); const email = require("../src/lib/notify/registry").getAdapter("email");
const { startVerification } = require("../src/lib/widget");
const { sendMail } = require("../src/lib/mail");
const note = (audience: string, extra: object = {}) => ({ id: "n1", workspace_id: "w", audience, conversation_id: null, payload: { workspace_name: "프루퍼", url: "https://x.co", locale: "ko", lines: ["안녕하세요"], replies: [{ name: "담당자", at: "2027-01-01T00:00:00Z", body: "답변" }], mail: null, ...extra } });
const last = () => sent[sent.length - 1];
const from = async (n: object, config: object = {}) => { const r = await email.send(n, { email: "a@x.co" }, config); ok(r.status === "sent", "발송 성공"); return last(); };
const chat = "noreply@chat.quiry.me";
(async () => {
  let i = await from(note("contact", { mail_from_name: "사이트", mail_reply_to: "help@x.co" }));
  ok(i.FromEmailAddress === `사이트 <${chat}>` && i.ReplyToAddresses[0] === "help@x.co" && i.TenantName === "quiry-system", "고객 알림: 사이트 이름, chat 주소, 답장 주소와 tenant 유지");
  i = await from(note("contact"));
  ok(i.FromEmailAddress === `담당자 <${chat}>`, "고객 알림: 보내는 이름이 없으면 답한 사람 이름");
  i = await from(note("contact", { mail_from_name: "사이트" }), { from: "설정 <x@y.co>" });
  ok(i.FromEmailAddress === `설정 <${chat}>`, "어댑터 config.from 은 이름만 쓴다");
  i = await from(note("contact", { mail_from_name: "사이트" }), { from: "x@y.co" });
  ok(i.FromEmailAddress === `사이트 <${chat}>`, "config.from 에 주소만 있으면 사이트 이름");
  for (const is_new of [true, false]) {
    i = await from(note("operator", { is_new, mail_from_name: "사이트" }));
    ok(i.FromEmailAddress === `quiry <${chat}>` && !i.ReplyToAddresses && i.TenantName === "quiry-system", `멤버 알림(${is_new ? "새 문의" : "새 메시지"}): quiry, chat 주소, Reply-To 없음`);
  }
  i = await from(note("operator"), { from: "x@y.co" });
  ok(i.FromEmailAddress === `quiry <${chat}>`, "멤버 알림: config.from 에 주소만 있으면 기본 이름");
  const v = { workspace: { id: "w", name: "프루퍼", theme: {}, settings: null }, widget: { agent_source: "workspace", mail_from_name: null, mail_reply_to: "help@x.co" }, deviceId: "d", contactId: "c" };
  await startVerification(v, "email", "a@x.co", "ko");
  ok(last().FromEmailAddress === `프루퍼 <${chat}>` && last().ReplyToAddresses[0] === "help@x.co" && last().TenantName === "quiry-system", "확인 코드: chat 주소");
  await startVerification({ ...v, widget: { ...v.widget, mail_from_name: "사이트" } }, "email", "a@x.co", "ko");
  ok(last().FromEmailAddress === `사이트 <${chat}>`, "확인 코드: 사이트의 보내는 이름");
  // 로그인, 초대, 요금, 사용량, 보관 안내는 from 을 넘기지 않고 sendMail 기본값을 쓴다
  await sendMail({ to: "a@x.co", subject: "s", html: "h", text: "h" });
  ok(last().FromEmailAddress === "quiry <noreply@send.quiry.me>", "그 밖의 시스템 메일은 send.quiry.me 그대로");
  const { readFileSync } = require("node:fs");
  const page = readFileSync("src/app/console/[ws]/settings/integrations/page.tsx", "utf8");
  ok(page.includes("<span>{MAIL_ADDR.chat}<small>") && !page.includes("MAIL_FROM"), "연동 화면은 chat 주소를 보여 준다");
})();
