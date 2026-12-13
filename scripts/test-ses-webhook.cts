// SES SNS 웹훅 시험(실제 SNS 메시지 모양 픽스처, db 와 fetch 를 가짜로). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-ses-webhook.cts
const { execSync } = require("node:child_process");
const { createSign } = require("node:crypto");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sns-"));
execSync(`openssl req -x509 -newkey rsa:2048 -nodes -keyout ${dir}/k.pem -out ${dir}/c.pem -subj /CN=sns -days 1 2>/dev/null`);
const key = fs.readFileSync(`${dir}/k.pem`, "utf8"), cert = fs.readFileSync(`${dir}/c.pem`, "utf8");
const TOPIC = "arn:aws:sns:ap-northeast-2:111122223333:ses-events", HOST = "https://sns.ap-northeast-2.amazonaws.com";
process.env.SES_EVENTS_TOPIC_ARN = TOPIC; process.env.SES_WEBHOOK_SECRET = "sec";

const calls: { fn: string; args: unknown[] }[] = [];
const fetched: string[] = [];
(globalThis as any).fetch = async (u: string) => { fetched.push(u); return { ok: true, text: async () => cert }; };
const q = (t: string) => { const b: any = {}; for (const k of ["select", "update"]) b[k] = (...a: unknown[]) => { calls.push({ fn: `${t}.${k}`, args: a }); return b; }; b.eq = (...a: unknown[]) => { calls.push({ fn: "eq", args: a }); return { select: () => ({ data: [{ id: "w1" }], error: null }) }; }; return b; };
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
require.cache[dbPath]!.exports = { db: () => ({ from: q }), must: (r: any) => r.data, rpc: async (n: string, a: unknown) => { calls.push({ fn: n, args: [a] }); } };

const sign = (m: any) => { const f: Record<string, string[]> = { Notification: ["Message", "MessageId", "Subject", "Timestamp", "TopicArn", "Type"], SubscriptionConfirmation: ["Message", "MessageId", "SubscribeURL", "Timestamp", "Token", "TopicArn", "Type"] };
  const s = f[m.Type].filter((k) => m[k] !== undefined).map((k) => `${k}\n${m[k]}\n`).join("");
  return createSign("RSA-SHA256").update(s).sign(key, "base64"); };
const sns = (type: string, message: unknown, over: any = {}) => { const m: any = { Type: type, MessageId: "m1", TopicArn: TOPIC, Message: typeof message === "string" ? message : JSON.stringify(message), Timestamp: "2026-12-14T00:00:00.000Z", SignatureVersion: "2", SigningCertURL: `${HOST}/SimpleNotificationService-abc.pem`, ...over };
  if (type === "SubscriptionConfirmation") { m.Token = "tok"; m.SubscribeURL = `${HOST}/?Action=ConfirmSubscription&Token=tok`; Object.assign(m, over); }
  m.Signature = over.Signature ?? sign(m); return m; };
const post = (r: any, body: unknown, headers: Record<string, string> = {}) => r.POST(new Request("http://x/api/send/ses-webhook", { method: "POST", headers, body: JSON.stringify(body) }));
const used = (fn: string) => calls.filter((c) => c.fn === fn);

(async () => {
  const r = require("../src/app/api/send/ses-webhook/route");
  const bounce = { eventType: "Bounce", mail: { messageId: "ses-1", tenant: "t1" }, bounce: { bounceType: "Permanent", timestamp: "2026-12-14T01:00:00.000Z" } };
  ok((await post(r, sns("Notification", bounce, { Signature: Buffer.from("bad").toString("base64") }))).status === 401, "서명이 틀린 메시지는 거절");
  ok((await post(r, sns("Notification", bounce, { SigningCertURL: "https://evil.example.com/a.pem" }))).status === 401, "다른 호스트의 인증서 주소는 거절");
  ok((await post(r, sns("Notification", bounce, { TopicArn: "arn:aws:sns:ap-northeast-2:1:other" }))).status === 401, "다른 토픽의 메시지는 거절");
  ok((await post(r, { ...sns("Notification", bounce), Message: JSON.stringify({ ...bounce, mail: { messageId: "x" } }) })).status === 401, "본문을 바꾸면 거절");
  ok(used("cmd_send_track").length === 0, "거절된 메시지는 아무것도 저장하지 않는다");

  fetched.length = 0;
  const c = await post(r, sns("SubscriptionConfirmation", "You have chosen to subscribe"));
  ok(c.status === 200 && fetched.some((u) => u.includes("ConfirmSubscription")), "구독 확인에 SubscribeURL 확인으로 답한다");

  await post(r, sns("Notification", bounce));
  await post(r, sns("Notification", { eventType: "Complaint", mail: { messageId: "ses-2" }, complaint: { timestamp: "2026-12-14T02:00:00.000Z" } }));
  await post(r, sns("Notification", { eventType: "Delivery", mail: { messageId: "ses-3" }, delivery: { timestamp: "2026-12-14T03:00:00.000Z" } }));
  await post(r, sns("Notification", { eventType: "Bounce", mail: { messageId: "ses-4" }, bounce: { bounceType: "Transient" } }));
  const t = used("cmd_send_track").map((x: any) => `${x.args[0].p_provider}:${x.args[0].p_kind}`);
  ok(t.join() === "ses-1:bounced,ses-2:complained,ses-3:delivered", "Bounce(Permanent), Complaint, Delivery 가 resend 와 같은 cmd_send_track 으로 저장된다(Transient 는 저장 안 함)");

  const dis = { "detail-type": "Sending Status Disabled", source: "aws.ses", time: "2026-12-14T04:00:00Z", detail: { tenantName: "ws-a", tenantId: "t-123" } };
  calls.length = 0;
  ok((await post(r, sns("Notification", dis))).status === 200, "SNS 로 온 tenant 정지 이벤트");
  const p1 = used("workspaces.update")[0]?.args[0] as any;
  ok(p1?.send_paused === true && p1.send_pause_reason === "Sending Status Disabled" && used("eq")[0].args.join() === "ses_tenant_id,t-123", "정지: send_paused true 와 사유, tenant ID 로 워크스페이스를 찾는다");
  calls.length = 0;
  ok((await post(r, { ...dis, "detail-type": "Sending Status Enabled" })).status === 401, "EventBridge 직접 호출은 비밀 없이 거절");
  ok((await post(r, { ...dis, "detail-type": "Sending Status Enabled" }, { authorization: "Bearer sec" })).status === 200, "EventBridge 직접 호출(비밀 포함)");
  const p2 = used("workspaces.update")[0]?.args[0] as any;
  ok(p2?.send_paused === false && p2.send_pause_reason === null, "재개: send_paused false");
  calls.length = 0;
  await post(r, sns("Notification", { "detail-type": "Advisor Recommendation Status Open", detail: { tenant: { tenantName: "ws-a" } } }));
  ok((used("workspaces.update")[0]?.args[0] as any)?.send_paused === true && used("eq")[0].args.join() === "ses_tenant_name,ws-a", "Advisor Open 은 정지, 이름으로도 찾는다");
})();
