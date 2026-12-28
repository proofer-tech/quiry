// 문의 답변 알림의 시스템 템플릿 읽기 시험(db 와 발송 계층을 가짜로). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-notify-system-template.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
let tplRow: any = { subject: "문의에 답변이 도착했어요", blocks: [{ type: "p", runs: [{ text: "남기신 문의에 " }, { text: "답변이 도착했어요." }] }] };
let tplFail = false;
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
const q: any = { select: () => q, eq: () => q, maybeSingle: () => (tplFail ? Promise.reject(new Error("db down")) : Promise.resolve({ data: tplRow, error: null })) };
require.cache[dbPath]!.exports = { ...require.cache[dbPath]!.exports, db: () => ({ from: () => q }), must: (r: any) => r.data };
const sent: any[] = [], opens: any[] = [];
require.cache[dbPath]!.exports.rpc = async (name: string, a: any) => { if (name === "cmd_send_delivery_open") { opens.push(a); return "d1"; } };
const fake = (name: string, exports: unknown) => { const p = require.resolve(name); require(name); require.cache[p]!.exports = exports; };
fake("@aws-sdk/client-sesv2", {
  SESv2Client: class { send = async (c: { input: any }) => { const i = c.input, h = i.Content.Simple; sent.push({ subject: h.Subject.Data, html: h.Body.Html.Data, source: opens[opens.length - 1]?.p_source }); return { MessageId: "m" }; }; },
  SendEmailCommand: class { constructor(public input: any) {} },
});
fake("@vercel/oidc-aws-credentials-provider", { awsCredentialsProvider: () => async () => ({}) });
process.env.SES_CONFIGURATION_SET = "cfg1"; process.env.SES_SYSTEM_TENANT = "quiry-system";
require("../src/lib/notify/core"); const emailAdapter = require("../src/lib/notify/registry").getAdapter("email"); // 운영과 같은 진입 순서(레지스트리 먼저)
const n: any = { id: "n1", workspace_id: "w", audience: "contact", conversation_id: null, payload: { workspace_name: "프루퍼", url: "https://x.co", locale: "ko", lines: ["안녕하세요"], replies: [{ name: "담당자", at: "2026-12-14T00:00:00Z", body: "답변 본문입니다" }], mail: null } };
(async () => {
  await emailAdapter.send(n, { email: "a@x.co" }, {});
  ok(sent[0].subject === "문의에 답변이 도착했어요" && sent[0].html.includes("남기신 문의에 답변이 도착했어요.") && sent[0].html.includes("답변 본문입니다") && sent[0].source === "system_template", "템플릿 행으로 제목과 본문을 만들고 system_template 으로 표시");
  tplRow = null; await emailAdapter.send(n, { email: "a@x.co" }, {});
  ok(sent[1].subject.includes("프루퍼") && !sent[1].html.includes("남기신 문의에") && sent[1].source === "notify" && sent[1].html.includes("답변 본문입니다"), "행이 없으면 기존 본문으로 대체");
  tplRow = { subject: "x", blocks: [] }; tplFail = true; await emailAdapter.send(n, { email: "a@x.co" }, {});
  ok(sent[2].source === "notify" && sent[2].subject === sent[1].subject, "읽기 실패도 기존 본문으로 대체");
  tplFail = false; await emailAdapter.send({ ...n, payload: { ...n.payload, locale: "en" } }, { email: "a@x.co" }, {});
  ok(sent[3].source === "notify", "한국어가 아니면 템플릿을 쓰지 않음");
  const { listSends } = require("../src/lib/send-data");
  const q2: any = { select: () => q2, eq: () => q2, in: () => Promise.resolve({ data: [{ id: "1", channel: "mail", subject: "s", sent_at: "t", opened_at: null, clicked_at: null, source: "system_template" }, { id: "2", channel: "mail", subject: "s", sent_at: "t", opened_at: null, clicked_at: null, source: "notify" }], error: null }) };
  require.cache[dbPath]!.exports.db = () => ({ from: () => q2 });
  require.cache[dbPath]!.exports.rpc = async (name: string) => (name === "send_list_page" ? [{ id: "1", sys: true, at: "t" }, { id: "2", sys: true, at: "t" }] : null);
  const { lines } = await listSends("w", { sys: true, limit: 10 });
  ok(lines[0].sys.system_template === true && lines[1].sys.system_template === false, "발송 기록에 시스템 템플릿 구분이 담김");
})();
