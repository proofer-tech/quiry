// 고지 메일의 보내는 사람: 항목의 사이트 이름과 그 사이트에 연결한 보내는 사람. 연결이 없으면 워크스페이스 첫 보내는 사람(db 를 메모리 가짜로).
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-send-notice-from.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
type Row = Record<string, any>;
const T: Record<string, Row[]> = {
  workspaces: [{ id: "w", slug: "w", name: "워크스페이스", plan: "free", hide_brand: false, settings: null, send_sender: { company: "회사", reply_to: "help@w.com", from_name: "기본 이름" }, locked_at: null, ses_tenant_name: null, send_domain_id: null, send_from_local: null }],
  send_mail_domains: [{ id: "d1", workspace_id: "w", domain: "w.com", status: "verified" }, { id: "d2", workspace_id: "w", domain: "shop.w.com", status: "verified" }],
  send_senders: [{ id: "s1", workspace_id: "w", name: "첫 사람", local_part: "hello", domain_id: "d1" }, { id: "s2", workspace_id: "w", name: "쇼핑", local_part: "care", domain_id: "d2" }, { id: "s3", workspace_id: "w", name: "푸터", local_part: "biz", domain_id: "d1", reply_to: "biz@w.com", company: "푸터 회사", address: "서울", contact: null }],
  send_sender_sites: [{ workspace_id: "w", sender_id: "s2", widget_id: "g2" }, { workspace_id: "w", sender_id: "s3", widget_id: "g3" }],
  widgets: [{ id: "g1", workspace_id: "w", name: "blog", display_name: null }, { id: "g2", workspace_id: "w", name: "shop", display_name: "쇼핑몰" }, { id: "g3", workspace_id: "w", name: "biz", display_name: null }],
  consent_items: [{ id: "i1", workspace_id: "w", widget_id: "g1" }, { id: "i2", workspace_id: "w", widget_id: "g2" }, { id: "i3", workspace_id: "w", widget_id: "g3" }],
};
function q(table: string) {
  const f: [string, any][] = [];
  const run = () => T[table].filter((r) => f.every(([k, v]) => r[k] === v));
  const b: any = { select: () => b, order: () => b, limit: () => b, eq: (k: string, v: any) => { f.push([k, v]); return b; },
    single: () => Promise.resolve({ data: run()[0], error: null }), maybeSingle: () => Promise.resolve({ data: run()[0] ?? null, error: null }),
    then: (a: any, c: any) => Promise.resolve({ data: run(), error: null }).then(a, c) };
  return b;
}
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
require.cache[dbPath]!.exports = { db: () => ({ from: q }), must: (r: any) => r.data, rpc: async () => null };
const { noticeFromItem, loadSendWs, withNoticeFrom, fromAddr } = require("../src/lib/send-data");
(async () => {
  const ws = await loadSendWs("w");
  const a = await noticeFromItem("w", "i2");
  ok(a.site === "쇼핑몰" && a.linked && a.name === "쇼핑" && a.address === "care@shop.w.com" && a.replyTo === "help@w.com", "연결한 보내는 사람이 있으면 사이트 이름과 그 사람의 표시 이름, 주소를 돌려준다");
  const w2 = withNoticeFrom(ws, a);
  ok(fromAddr(w2) === "care@shop.w.com" && w2.sender.from_name === "쇼핑" && w2.sender.reply_to === "help@w.com" && w2.sender.company === "회사", "From, 표시 이름, 답장 주소, 꼬리말이 그 사람 기준이다");
  const b = await noticeFromItem("w", "i1");
  ok(b.site === "blog" && !b.linked && b.address === "hello@w.com" && b.name === "기본 이름", "연결이 없으면 사이트 이름만 바뀌고 보내는 사람은 첫 보내는 사람이다");
  ok(withNoticeFrom(ws, b) === ws && fromAddr(ws) === "hello@w.com", "연결이 없으면 ws 를 그대로 쓴다(다른 발송과 같다)");
  const c = await noticeFromItem("w", "i3");
  ok(c.replyTo === "biz@w.com" && c.footer.reply_to === "biz@w.com" && c.footer.company === "푸터 회사" && c.footer.address === "서울", "새 열 값이 있으면 답장 주소와 꼬리말이 그 값이다");
  ok(c.footer.contact === undefined && c.footer.btn_color === ws.sender.btn_color, "비운 필드는 워크스페이스 공통 값으로 따로 폴백한다");
  ok(JSON.stringify(a.footer) === JSON.stringify({ ...ws.sender, from_name: "쇼핑" }) && JSON.stringify(b.footer) === JSON.stringify({ ...ws.sender, from_name: "기본 이름" }), "새 열이 모두 비면 꼬리말이 고치기 전과 같다");
})();
