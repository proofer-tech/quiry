// 시스템 메일(sendMail)이 SES quiry-system tenant 로 나가는지 본다. 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-system-mail.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const inputs: Record<string, any>[] = [];
const fake = (name: string, exports: unknown) => { const p = require.resolve(name); require(name); require.cache[p]!.exports = exports; };
fake("@aws-sdk/client-sesv2", {
  SESv2Client: class { send = async (c: { input: Record<string, any> }) => { inputs.push(c.input); return { MessageId: "mid-" + inputs.length }; }; },
  SendEmailCommand: class { constructor(public input: Record<string, any>) {} },
});
fake("@vercel/oidc-aws-credentials-provider", { awsCredentialsProvider: () => async () => ({}) });
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
const rpcs: string[] = [];
require.cache[dbPath]!.exports = { db: () => ({}), must: (r: any) => r.data, rpc: async (n: string) => { rpcs.push(n); } };
process.env.SES_CONFIGURATION_SET = "cfg1"; process.env.SES_SYSTEM_TENANT = "quiry-system";
let resend = 0; (globalThis as any).fetch = async () => { resend++; return new Response("{}"); };
(async () => {
  const { sendMail } = require("../src/lib/mail");
  const r = await sendMail({ to: "a@b.co", subject: "로그인 링크", html: "<a href='https://q/x'>로그인</a>", text: "https://q/x", replyTo: "r@b.co", workspaceId: "w1" });
  const i = inputs[0];
  ok(r.id === "mid-1", "SES MessageId 를 돌려준다");
  ok(i.TenantName === "quiry-system" && i.ConfigurationSetName === "cfg1", "quiry-system tenant 와 configuration set 을 싣는다");
  ok(/<noreply@send\.quiry\.me>$/.test(i.FromEmailAddress) && i.ReplyToAddresses[0] === "r@b.co", "보내는 사람 send.quiry.me, 답장 주소는 그대로");
  ok(i.Content.Simple.Headers === undefined, "수신 거부 헤더를 달지 않는다");
  ok(resend === 0 && rpcs.join() === "ses_rate_take,mail_usage_bump", "Resend 를 부르지 않고 사용량은 1 올린다");
})();
