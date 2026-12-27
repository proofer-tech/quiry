// 센드 버튼 색 시험: 글자 흑백(흰색 우선), 색 결정 순서, 블록 정리, 설정 정리, MCP 도구(create_send, update_send, get/update_send_settings)로 넣고 읽기.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-send-btn-color.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const { btnInk, btnColor, cleanBlocks, renderMail } = require("../src/lib/send-blocks");
const { cleanSendSettings } = require("../src/lib/app-settings");

// 글자 색: 흰 글자 대비 3:1 이상이면 흰색, 아래면 검정(시안 PR #138)
ok(btnInk("#F5C84C") === "#000000", "#F5C84C(밝은 노랑) -> 검정 글자");
ok(btnInk("#3A79E3") === "#FFFFFF", "#3A79E3(흰 4.2:1, 검정 5.0:1) -> 흰 글자(흰색 우선)");
ok(btnInk("#C2410C") === "#FFFFFF", "#C2410C -> 흰 글자");
ok(btnInk("#FFFFFF") === "#000000" && btnInk("#000000") === "#FFFFFF", "흰 버튼은 검정, 검정 버튼은 흰 글자");
ok(btnInk("#949494") === "#FFFFFF" && btnInk("#969696") === "#000000", "경계: #949494(3.03:1) 흰색, #969696(2.96:1) 검정");

// 색 결정 순서: 블록 > 워크스페이스 기본 > #C2410C
ok(btnColor("#123abc", "#3A79E3") === "#123ABC", "블록 색이 먼저");
ok(btnColor(undefined, "#3a79e3") === "#3A79E3", "블록 색이 없으면 워크스페이스 기본 색");
ok(btnColor("red", null) === "#C2410C" && btnColor(undefined, "") === "#C2410C", "둘 다 없거나 틀리면 #C2410C");

// 블록 정리: 형식이 맞는 color 만 남긴다
const bs = cleanBlocks([
  { type: "btn", label: "A", url: "https://x.co", color: "#f5c84c" },
  { type: "btn", label: "B", url: "https://x.co", color: "red" },
  { type: "btn", label: "C", url: "https://x.co", color: "#12345" },
  { type: "btn", label: "D", url: "https://x.co", color: "#123456;x" },
]);
ok(bs[0].color === "#F5C84C", "맞는 색은 남기고 대문자로");
ok(!("color" in bs[1]) && !("color" in bs[2]) && !("color" in bs[3]), "틀린 색은 버린다");

// 보낼 HTML: 버튼 배경과 글자
const base = { subject: "S", preheader: "", name: "Kim", nameFallback: "there", brandName: "B", unsubUrl: "https://x.co/u", replyNote: "r", unsubLabel: "u", sentByLabel: null };
const html = (blocks: unknown, sender: Record<string, string>) => renderMail({ ...base, blocks: cleanBlocks(blocks), sender }).html as string;
const btnTd = (h: string) => h.match(/bgcolor="(#[0-9A-F]{6})" style="border-radius:8px;"><a [^>]*color:(#[0-9A-F]{6});/)!.slice(1, 3).join(" ");
ok(btnTd(html([{ type: "btn", label: "Go", url: "https://x.co" }], {})) === "#C2410C #FFFFFF", "색이 없으면 #C2410C, 흰 글자");
ok(btnTd(html([{ type: "btn", label: "Go", url: "https://x.co" }], { btn_color: "#F5C84C" })) === "#F5C84C #000000", "워크스페이스 기본 색(밝은 색)이면 검정 글자");
ok(btnTd(html([{ type: "btn", label: "Go", url: "https://x.co", color: "#3A79E3" }], { btn_color: "#F5C84C" })) === "#3A79E3 #FFFFFF", "블록 색이 워크스페이스 기본 색보다 먼저");
ok(/<a href="https:\/\/x\.co\/l" target="_blank" style="color:#C2410C;/.test(html([{ type: "p", runs: [{ text: "l", href: "https://x.co/l" }] }], { btn_color: "#3A79E3" })), "본문 링크 색은 #C2410C 그대로");

// 설정 정리: 기본 버튼 색
ok(cleanSendSettings({ btn_color: "#3a79e3" }).btn_color === "#3A79E3", "설정: 맞는 색은 대문자로 저장");
ok(cleanSendSettings({ btn_color: "blue" }).btn_color === "", "설정: 틀린 색은 비운다");
ok(!("btn_color" in cleanSendSettings({ from_name: "x" })), "설정: 들어오지 않은 키는 건드리지 않는다");

// MCP: 가짜 db 에 실제 도구 코드를 붙인다
const WS = "w", SID = "11111111-1111-4111-8111-111111111111";
const ws: any = { id: WS, slug: "w", name: "W", plan: "free", hide_brand: false, settings: { services: { send: true } }, send_sender: { company: "C" }, locked_at: null, ses_tenant_name: null, send_domain_id: null, send_from_local: null };
let send: any = null; const events: any[] = [];
const q = (table: string) => { const b: any = { select: () => b, eq: () => b, is: () => b, order: () => b, update: (v: any) => { if (table === "workspaces") Object.assign(ws, v); return b; },
  single: () => Promise.resolve({ data: table === "workspaces" ? ws : send, error: null }), maybeSingle: () => Promise.resolve({ data: table === "workspaces" ? ws : send, error: null }),
  then: (a: any, c: any) => Promise.resolve({ data: [ws], error: null }).then(a, c) }; return b; };
const rpcFn = async (fn: string, args: any) => {
  if (fn === "cmd_send_create") { send = { id: SID, workspace_id: WS, status: "draft", subject: args.p_subject, preheader: "", blocks: args.p_blocks, audience: {}, links: {} }; return { data: SID, error: null }; }
  if (fn === "cmd_send_update") { Object.assign(send, args.p_patch); return { data: null, error: null }; }
  if (fn === "emit_event") { events.push(args); return { data: null, error: null }; }
  return { data: null, error: null };
};
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
require.cache[dbPath]!.exports = { db: () => ({ from: q, rpc: rpcFn }), must: (r: any) => { if (r.error) throw new Error(r.error.message); return r.data; }, rpc: async (fn: string, a: any) => (await rpcFn(fn, a)).data };
const tools: Record<string, (a: any, ctx: any) => Promise<any>> = {};
const { registerSend } = require("../src/lib/mcp/send");
registerSend({ registerTool: (name: string, def: any, cb: any) => { tools[name] = (a: any, ctx: any) => cb(def.inputSchema.parse(a), ctx); } });
const ctx = (keys: string[]) => ({ http: { authInfo: { extra: { tok: { workspaceId: WS, tokenId: "t", accountId: "a", keys: new Set(keys) } } } } });
const body = (r: any) => JSON.parse(r.content[0].text);
(async () => {
  const c = body(await tools.create_send({ subject: "Hi", blocks: [{ type: "btn", label: "A", url: "https://x.co", color: "#f5c84c" }, { type: "btn", label: "B", url: "https://x.co", color: "nope" }] }, ctx(["send.write"])));
  ok(c.blocks[0].color === "#F5C84C" && !("color" in c.blocks[1]), "MCP create_send: btn color 를 넣고 읽는다, 틀린 값은 버린다");
  const u = body(await tools.update_send({ send_id: SID, blocks: [{ type: "btn", label: "A", url: "https://x.co", color: "#3A79E3" }, { type: "btn", label: "B", url: "https://x.co", color: "#zzzzzz" }] }, ctx(["send.write"])));
  ok(u.blocks[0].color === "#3A79E3" && !("color" in u.blocks[1]), "MCP update_send: btn color 를 바꾸고 읽는다, 틀린 값은 버린다");
  ok(body(await tools.get_send_settings({}, ctx(["send.read"]))).btn_color === null, "MCP get_send_settings: 기본 색이 없으면 null");
  const s = body(await tools.update_send_settings({ btn_color: "#3a79e3" }, ctx(["send.write"])));
  ok(s.btn_color === "#3A79E3" && ws.send_sender.company === "C", "MCP update_send_settings: 기본 색 저장, 다른 값은 그대로");
  ok(body(await tools.get_send_settings({}, ctx(["send.read"]))).btn_color === "#3A79E3", "MCP get_send_settings: 저장한 기본 색을 읽는다");
  ok(events.some((e) => e.p_type === "workspace.settings_updated"), "MCP update_send_settings: 설정 변경 이벤트를 남긴다");
  const bad = await tools.update_send_settings({ btn_color: "blue" }, ctx(["send.write"]));
  ok(!!bad.isError && ws.send_sender.btn_color === "#3A79E3", "MCP update_send_settings: 틀린 색은 거절하고 저장된 색을 지우지 않는다");
  ok(!!(await tools.update_send_settings({ btn_color: "#000000" }, ctx(["send.read"]))).isError, "MCP update_send_settings: send.write 없으면 거절");
  ok(body(await tools.update_send_settings({ btn_color: null }, ctx(["send.write"]))).btn_color === null, "MCP update_send_settings: null 이면 지운다");
  console.log("send-btn-color ok");
})().catch((e) => { console.error(e); process.exit(1); });
