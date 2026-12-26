// 약관 고지 공통 함수 시험(로컬, 실제 메일 발송 없음): 미리보기와 실제 예약이 같은 제목, 본문, 보내는 사람을 쓰는지, 미리보기는 아무것도 쓰지 않는지, notice_exists 가 MCP 와 콘솔 코드로 나오는지.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-term-notice-common.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const rpcs: string[] = [];
const srv = createServer((req, res) => {
  let raw = ""; req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const u = new URL(req.url!, "http://x"); const last = u.pathname.split("/").pop()!; const single = (req.headers.accept ?? "").includes("object");
    const json = (v: unknown, code = 200) => { res.statusCode = code; res.setHeader("content-type", "application/json"); res.end(JSON.stringify(v)); };
    if (u.pathname.includes("/rpc/")) { rpcs.push(last); if (last === "cmd_consent") return json({ message: "notice_exists", code: "P0001" }, 400); return json(1); }
    if (last === "workspaces") { const r = { id: "w", slug: "w", name: "w", plan: "partner", settings: {}, locked_at: null, deleted_at: null }; return json(single ? r : [r]); }
    json(single ? null : []);
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";

const { previewNotice, scheduleNotice, noticeError } = await import("../src/lib/term-notify");
const MSG = "안녕하세요.\n\n- 첫째\n- 둘째\n\n[자세히](https://quiry.me/a) https://quiry.me/b";
const load = async () => ({ textId: "t1", itemId: "i1", itemName: "서비스 이용약관", templateKey: null, effectiveOn: "2027-01-20", version: "20270120-1", prevVersion: "20261201-1", message: MSG, notifyAt: "2026-12-31T10:00:00+09:00", unfavorable: false, slug: "w", wsName: "워크스페이스" });
const writes: unknown[] = [];
const io = {
  consenters: async () => [{ contact_id: "c1", email: "a@x.co", name: "가" }, { contact_id: "c2", email: "b@x.co", name: "나" }],
  from: async () => ({ site: "쇼핑몰", widgetId: "g2", replyTo: "help@w.com", address: "care@shop.w.com", name: "쇼핑" }),
  add: (async (_w: string, _a: unknown, inp: unknown) => { writes.push(inp); return { send_id: "s1", created: true, added: 2 }; }) as never,
  record: (async () => ({ recorded: 2 })) as never,
};
const d = { load, io };

const pv = await previewNotice("w", "t1", {}, d);
assert.ok(pv && pv.recipients === 2 && writes.length === 0, "미리보기는 받는 사람 수만 세고 아무것도 쓰지 않는다");
assert.equal(pv.from.site, "쇼핑몰"); assert.equal(pv.from.address, "care@shop.w.com"); assert.equal(pv.contact, "help@w.com");
assert.ok(pv.subject.includes("쇼핑몰"), "제목에 항목 사이트 이름");

await scheduleNotice("w", { type: "system" }, "t1", d);
const inp = writes[0] as { widgetId: string; items: { subject: string; blocks: unknown[] }[]; kind: string; sendAt: Date };
assert.equal(inp.items.length, 2, "동의자마다 한 통"); assert.equal(inp.widgetId, "g2", "보내는 사람의 사이트");
assert.equal(inp.items[0].subject, pv.subject, "실제 예약 제목 = 미리보기 제목");
// 철회 링크만 받는 사람마다 다르다: 그것을 빼면 본문이 같다
const norm = (b: unknown) => JSON.stringify(b).replace(/\/u\/[A-Za-z0-9]+/g, "/u/X");
assert.equal(norm(inp.items[0].blocks), norm(pv.blocks), "실제 예약 본문 = 미리보기 본문");
assert.equal(inp.sendAt.toISOString(), new Date("2026-12-31T10:00:00+09:00").toISOString());
const pm = await previewNotice("w", "t1", { message: null }, d);
assert.notEqual(norm(pm!.blocks), norm(pv.blocks), "message 를 주면 저장된 안내문 대신 쓴다");

// 바뀐 이유: 없으면 지금 메일과 같고, 있으면 시행일 문장 아래 한 문장. 미리보기와 실제 메일이 같다. 배포 메모는 싣지 않는다
const flat = (b: unknown) => JSON.stringify(b);
const before = pv.blocks.length;
assert.ok(!flat(pv.blocks).includes("이번 변경은") && !flat(pv.blocks).includes("바뀌는 이유"), "이유 없음: 문장 없음");
for (const [reason, want] of [
  [{ code: "law" as const }, "이번 변경은 법령 내용을 반영하기 위한 것입니다."],
  [{ code: "custom" as const, text: "환불 방식이 바뀌었어요" }, "바뀌는 이유: 환불 방식이 바뀌었어요"],
] as const) {
  const l = async () => ({ ...(await load()), message: null, reason, deploy_note: "내부 메모" });
  const p = (await previewNotice("w", "t1", {}, { load: l, io }))!;
  const i = p.blocks.findIndex((b) => flat(b).includes(want));
  assert.ok(i === 1 && flat(p.blocks[0]).includes("부터 약관이 바뀝니다"), "이유 문장 위치: " + flat(p.blocks));
  writes.length = 0;
  await scheduleNotice("w", { type: "system" }, "t1", { load: l, io });
  const sent = (writes[0] as typeof inp).items[0].blocks;
  assert.equal(norm(sent), norm(p.blocks), "이유: 실제 메일 = 미리보기");
  assert.ok(!flat(sent).includes("내부 메모"), "deploy_note 비노출");
}
const over = (await previewNotice("w", "t1", { reason: { code: "wording" } }, d))!;
assert.ok(over.blocks.length === before + 1 && flat(over.blocks).includes("표현을 알기 쉽게"), "미리보기는 준 이유를 쓴다");
const { changeNoticeMail } = await import("../src/lib/term-notify");
const en = changeNoticeMail({ site: "s", itemName: "Terms", effectiveOn: "2027-01-20", withdrawUrl: "u", templateKey: null, reason: { code: "custom", text: "new refunds" } }, "en");
assert.ok(flat(en.blocks).includes("Reason for the change: new refunds"), "en");
const adc = { site: "s", itemName: "광고", effectiveOn: "2027-01-20", withdrawUrl: "u", templateKey: "marketing_email" };
assert.equal(flat(changeNoticeMail({ ...adc, reason: { code: "law" } })), flat(changeNoticeMail(adc)), "광고 수신 동의 메일은 그대로");
const { noticeReason } = await import("../src/lib/term-notice-rule");
assert.equal(noticeReason("custom", " "), "invalid"); assert.equal(noticeReason("etc"), "invalid"); assert.equal(noticeReason("custom", "가".repeat(201)), "invalid");
assert.equal(noticeReason(""), null); assert.deepEqual(noticeReason("custom", " a\n b "), { code: "custom", text: "a b" });

// notice_exists: 콘솔 코드와 MCP 오류
assert.equal(noticeError(new Error("notice_exists")), "notice_exists");
const { registerConsent } = await import("../src/lib/mcp/consent");
type H = (a: unknown, c: unknown) => Promise<{ isError?: boolean; content: { text: string }[] }>;
const tools: Record<string, H> = {};
registerConsent({ registerTool: (n: string, _c: unknown, h: H) => { tools[n] = h; } } as never);
const ctx = { http: { authInfo: { extra: { tok: { tokenId: "t", apiTokenId: "t", workspaceId: "w", accountId: "a", keys: new Set(["term.write"]) } } } } };
const r = await tools.notify_consent_text({ text_id: "00000000-0000-4000-8000-000000000000" }, ctx);
assert.ok(r.isError && r.content[0].text === "notice_exists", "MCP notice_exists 오류: " + JSON.stringify(r));
assert.ok(tools.preview_consent_notice && tools.publish_consent_text);
console.log("ok");
srv.close();
