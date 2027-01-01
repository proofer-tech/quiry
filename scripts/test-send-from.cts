// 센드 보내는 주소 시험. 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-send-from.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
process.env.SES_FROM_DOMAIN = "pub.example.com";
const { fromAddr, SendError } = require("../src/lib/send-data");
const base = { id: "w", slug: "w", name: "W", plan: "free", hide_brand: false, send_enabled: true, link_enabled: false, sender: {}, accent: null, locked: false };
const ses = { ...base, send_provider: "ses", send_domain: "acme.com", send_from_local: "hello" };
ok(fromAddr(ses) === "hello@acme.com", "ses 일반 발송은 verified 도메인과 앞부분으로 나간다");
ok(fromAddr({ ...ses, send_from_local: null }) === "noreply@acme.com", "앞부분이 없으면 noreply");
ok(fromAddr(ses, true) === "noreply@pub.example.com", "시험 발송만 SES_FROM_DOMAIN 으로 나간다");
let msg = ""; try { fromAddr({ ...ses, send_domain: null }); } catch (e) { msg = (e as Error).message; }
ok(msg === "send_domain_required", "verified 도메인이 없으면 send_domain_required 로 막힌다(예약 발송은 수신자 실패 사유로 남는다)");
ok(fromAddr({ ...ses, send_domain: null }, true) === "noreply@pub.example.com", "도메인이 없어도 시험 발송은 된다");
delete process.env.SES_FROM_DOMAIN;
ok(fromAddr(ses, true) === "noreply@send.quiry.me", "SES_FROM_DOMAIN 이 없으면 시험 발송은 send.quiry.me 로 나간다");
const { MAIL_ADDR } = require("../src/lib/mail-addr");
ok(Object.values(MAIL_ADDR).join() === "noreply@chat.quiry.me,noreply@term.quiry.me,noreply@send.quiry.me", "서비스별 메일 주소");
ok(fromAddr({ ...ses, send_provider: "resend" }) === "hello@acme.com", "send_provider 값과 상관없이 verified 도메인으로 나간다");
ok(new SendError("domain_required").message === "send_domain_required", "SendError domain_required 코드");
