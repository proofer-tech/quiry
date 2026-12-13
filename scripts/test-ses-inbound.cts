// SES 수신 웹훅 시험(실제 SNS 수신 알림 모양 픽스처, S3 와 recordReply 는 가짜로). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-ses-inbound.cts
const { execSync } = require("node:child_process");
const { createSign } = require("node:crypto");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sns-"));
execSync(`openssl req -x509 -newkey rsa:2048 -nodes -keyout ${dir}/k.pem -out ${dir}/c.pem -subj /CN=sns -days 1 2>/dev/null`);
const key = fs.readFileSync(`${dir}/k.pem`, "utf8"), cert = fs.readFileSync(`${dir}/c.pem`, "utf8");
const TOPIC = "arn:aws:sns:ap-northeast-2:111122223333:ses-inbound", HOST = "https://sns.ap-northeast-2.amazonaws.com";
process.env.SES_INBOUND_TOPIC_ARN = TOPIC; process.env.SES_INBOUND_BUCKET = "inb";
(globalThis as any).fetch = async () => ({ ok: true, text: async () => cert });
const replies: any[][] = [], reads: any[][] = [];
let raw = "";
const sd = require.resolve("../src/lib/send-data"); require("../src/lib/send-data");
require.cache[sd]!.exports = { ...require.cache[sd]!.exports, recordReply: async (...a: any[]) => { replies.push(a); } };
const ib = require.resolve("../src/lib/ses-inbound"); const real = require("../src/lib/ses-inbound");
require.cache[ib]!.exports = { ...real, readRaw: async (...a: any[]) => { reads.push(a); return Buffer.from(raw); } };

const sign = (m: any) => createSign("RSA-SHA256").update(["Message", "MessageId", "Subject", "Timestamp", "TopicArn", "Type"].filter((k) => m[k] !== undefined).map((k) => `${k}\n${m[k]}\n`).join("")).sign(key, "base64");
const sns = (message: unknown, over: any = {}) => { const m: any = { Type: "Notification", MessageId: "m1", TopicArn: TOPIC, Message: JSON.stringify(message), Timestamp: "2026-12-14T00:00:00.000Z", SignatureVersion: "2", SigningCertURL: `${HOST}/SimpleNotificationService-abc.pem`, ...over }; m.Signature = over.Signature ?? sign(m); return m; };
const post = (r: any, body: unknown) => r.POST(new Request("http://x/api/send/ses-inbound", { method: "POST", body: JSON.stringify(body) }));
const recv = (to: string) => ({ notificationType: "Received", mail: { messageId: "abc123", source: "a@b.com", destination: [to] }, receipt: { recipients: [to], action: { type: "S3", bucketName: "evil", objectKey: "in/abc123" } } });
const TOK = "AbCdEfGhIjKlMnOp12";

(async () => {
  const r = require("../src/app/api/send/ses-inbound/route");
  ok((await post(r, sns(recv(`r+${TOK}@send.quiry.me`), { Signature: Buffer.from("bad").toString("base64") }))).status === 401, "서명이 틀린 메시지는 거절");
  ok((await post(r, sns(recv(`r+${TOK}@send.quiry.me`), { TopicArn: "arn:aws:sns:ap-northeast-2:1:other" }))).status === 401, "다른 토픽은 거절");
  ok(replies.length === 0 && reads.length === 0, "거절된 메시지는 S3 도 DB 도 건드리지 않는다");

  raw = `From: a@b.com\r\nTo: r+${TOK}@send.quiry.me\r\nSubject: Re: hi\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${Buffer.from("네 좋아요\n\n> 원문 인용").toString("base64")}\r\n`;
  const a = await post(r, sns(recv(`r+${TOK}@send.quiry.me`)));
  ok(a.status === 200 && replies.length === 1 && replies[0][0] === TOK && replies[0][1].includes("네 좋아요"), "답장이 recordReply 로 넘어간다: " + JSON.stringify(replies[0]));
  ok(!replies[0][1].includes("원문 인용"), "인용은 unquote 로 걷힌다");
  ok(reads[0][0] === "inb" && reads[0][1] === "in/abc123", "버킷은 환경변수, 키는 알림의 objectKey");

  replies.length = reads.length = 0;
  const logs: string[] = []; const ol = console.log; console.log = (...x: unknown[]) => { logs.push(x.join(" ")); };
  const n = await post(r, sns(recv("someone@send.quiry.me")));
  console.log = ol;
  ok(n.status === 200 && replies.length === 0 && reads.length === 0 && logs[0].includes("no_token"), "토큰 없는 메일은 200 과 로그만");
})();
