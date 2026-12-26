// 고지 미리보기가 실제 발송 경로(withNoticeFrom -> renderFor)와 같은 From, Reply-To, 본문, 꼬리말을 내는지(db 는 시험에서 쓰지 않는다).
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-notice-preview-parity.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
require.cache[dbPath]!.exports = { db: () => { throw new Error("no db"); }, must: (r: any) => r.data, rpc: async () => null };
const { previewNotice } = require("../src/lib/term-notify");
const { withNoticeFrom, previewMail, fromAddr } = require("../src/lib/send-data");
const ws = { id: "w", slug: "w", name: "with CTO", plan: "free", hide_brand: false, send_enabled: true, link_enabled: true, accent: null, locked: false, send_domain: "withcto.com", send_from_local: "contact",
  sender: { company: "with CTO", address: "https://withcto.com", contact: "contact@withcto.com", from_name: "with CTO: 운영팀", reply_to: "contact@withcto.com" } };
const footer = { ...ws.sender, company: "프루퍼 주식회사", address: "https://quiry.me", contact: "contact@quiry.me", from_name: "quiry", reply_to: "contact@quiry.me" };
const linked = { site: "quiry", widgetId: "g", name: "quiry", address: "noreply@send.quiry.me", replyTo: "contact@quiry.me", domain: "send.quiry.me", local: "noreply", footer, linked: true };
const plain = { site: "with CTO", widgetId: null, name: "with CTO: 운영팀", address: "contact@withcto.com", replyTo: "contact@withcto.com", domain: "withcto.com", local: "contact", footer: ws.sender, linked: false };
const load = async () => ({ textId: "t", itemId: "i", itemName: "이용약관", templateKey: null, effectiveOn: "2027-01-20", version: "v1", prevVersion: null, message: null, notifyAt: "2026-12-31T10:00:00+09:00", unfavorable: false, slug: "w", wsName: "with CTO" });
const io = (f: any) => ({ consenters: async () => [], from: async () => f, add: (async () => ({})) as never, record: (async () => ({})) as never });
(async () => {
  const pv = await previewNotice("w", "t", {}, { load, io: io(linked), ws });
  const all = JSON.stringify(pv);
  ok(!!pv?.mail && !/with ?CTO|withcto/i.test(all), "보내는 사람을 연결한 사이트의 미리보기에 워크스페이스 공통 값이 0번 나온다");
  ok(pv.mail.from === '"quiry" <noreply@send.quiry.me>' && pv.mail.replyTo === "contact@quiry.me" && pv.contact === "contact@quiry.me", "From, Reply-To, 거부 연락처는 보내는 사람 기준이다");
  ok(pv.mail.html.includes("프루퍼 주식회사") && pv.mail.html.includes("https://quiry.me") && pv.mail.text.includes("contact@quiry.me"), "html, text 꼬리말은 보내는 사람 값이다");
  const w2 = withNoticeFrom(ws, linked);
  ok(pv.mail.html === previewMail(w2, { subject: pv.subject, preheader: "", blocks: pv.blocks, links: {} }, null, "ko").html && fromAddr(w2) === "noreply@send.quiry.me", "미리보기 html 은 실제 발송 렌더와 같다");
  const pp = await previewNotice("w", "t", {}, { load, io: io(plain), ws });
  ok(pp.mail.from!.endsWith("<contact@withcto.com>") && pp.mail.replyTo === "contact@withcto.com" && pp.contact === "contact@withcto.com" && pp.mail.html === previewMail(ws, { subject: pp.subject, preheader: "", blocks: pp.blocks, links: {} }, null, "ko").html, "보내는 사람이 없는 사이트는 워크스페이스 값 그대로다");
  ok(withNoticeFrom(ws, plain) === ws, "연결이 없으면 ws 를 그대로 쓴다");
})();
