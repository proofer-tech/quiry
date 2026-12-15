// SES 발송 시험(SDK 를 가짜로 바꿔 끼운다). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-send-ses.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const inputs: Record<string, any>[] = []; const stamps: number[] = [];
const fake = (name: string, exports: unknown) => { const p = require.resolve(name); require(name); require.cache[p]!.exports = exports; };
fake("@aws-sdk/client-sesv2", {
  SESv2Client: class { send = async (c: { input: Record<string, any> }) => { inputs.push(c.input); stamps.push(Date.now()); return { MessageId: "mid-" + inputs.length }; }; },
  SendEmailCommand: class { constructor(public input: Record<string, any>) {} },
});
fake("@vercel/oidc-aws-credentials-provider", { awsCredentialsProvider: () => async () => ({}) });
process.env.SES_CONFIGURATION_SET = "cfg1";
(async () => {
  const { PROVIDERS, sesGate } = require("../src/lib/send-data");
  // DB 카운터 대신 같은 규칙(1050ms 창에 14자리)의 메모리 표를 끼운다. 두 "인스턴스"가 한 표를 함께 쓴다
  const slots: number[] = [];
  sesGate.take = async () => { const t = Date.now(), live = slots.filter((x) => x > t - 1050); if (live.length < 14) { slots.push(t); return 0; } return live[0] + 1050 - t; };
  const r = await PROVIDERS.ses({ to: "a@b.co", from: "x <noreply@send-test.proofer.tech>", subject: "s", html: "<p>h</p>", text: "h", unsubUrl: "https://q.io/u/abc", tenant: "ten1" });
  const i = inputs[0], h = Object.fromEntries(i.Content.Simple.Headers.map((x: any) => [x.Name, x.Value]));
  ok(r.id === "mid-1", "MessageId 를 provider id 로 돌려준다");
  ok(i.TenantName === "ten1" && i.ConfigurationSetName === "cfg1", "TenantName, ConfigurationSetName 을 싣는다");
  ok(h["List-Unsubscribe"] === "<https://q.io/api/send/unsub/abc>" && h["List-Unsubscribe-Post"] === "List-Unsubscribe=One-Click", "List-Unsubscribe 두 헤더를 싣는다");
  inputs.length = 0; stamps.length = 0;
  await Promise.all(Array.from({ length: 30 }, () => PROVIDERS.ses({ to: "a@b.co", from: "f", subject: "s", html: "h", text: "h", unsubUrl: "https://q.io/u/abc" })));
  let max = 0; for (let a = 0; a < stamps.length; a++) max = Math.max(max, stamps.filter((t) => t >= stamps[a] && t < stamps[a] + 1000).length);
  ok(stamps.length === 30 && max <= 14, `어느 1초 구간에도 14통을 넘지 않는다(최대 ${max})`);
})();
