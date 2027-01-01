// MCP 보내는 사람 도구(list_senders, create_sender, update_sender)의 권한, 워크스페이스 범위, 오류 코드, 감사 이벤트 시험(db 를 메모리 가짜로).
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-mcp-senders.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
type Row = Record<string, any>;
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const S1 = U(1), S2 = U(2), S3 = U(3), OTHER_SITE = U(4), D1 = U(11), PENDING = U(12), OTHER_DOMAIN = U(13), OTHER_SENDER = U(21);
const T: Record<string, Row[]> = {
  workspaces: [{ id: "w", plan: "free", send_sender: { company: "C" } }, { id: "o", plan: "free", send_sender: {} }],
  widgets: [{ id: S1, workspace_id: "w" }, { id: S2, workspace_id: "w" }, { id: S3, workspace_id: "w" }, { id: OTHER_SITE, workspace_id: "o" }],
  send_mail_domains: [{ id: D1, workspace_id: "w", domain: "a.com", status: "verified" }, { id: PENDING, workspace_id: "w", domain: "b.com", status: "pending" }, { id: OTHER_DOMAIN, workspace_id: "o", domain: "o.com", status: "verified" }],
  send_senders: [{ id: OTHER_SENDER, workspace_id: "o", name: "남", local_part: "x", domain_id: OTHER_DOMAIN }], send_sender_sites: [],
};
let seq = 100;
function q(table: string) {
  let op = "select", patch: any; const f: [string, any][] = []; const inn: [string, any[]][] = [];
  const run = () => {
    const rows = T[table].filter((r) => f.every(([k, v]) => r[k] === v) && inn.every(([k, v]) => v.includes(r[k])));
    if (op === "insert") { const a = (Array.isArray(patch) ? patch : [patch]).map((p: Row) => ({ id: U(++seq), ...p })); T[table].push(...a); return a; }
    if (op === "update") { rows.forEach((r) => Object.assign(r, patch)); return rows; }
    if (op === "delete") { T[table] = T[table].filter((r) => !rows.includes(r)); return rows; }
    return rows;
  };
  const b: any = { select: () => b, order: () => b, insert: (v: any) => { op = "insert"; patch = v; return b; }, update: (v: Row) => { op = "update"; patch = v; return b; }, delete: () => { op = "delete"; return b; },
    eq: (k: string, v: any) => { f.push([k, v]); return b; }, in: (k: string, v: any[]) => { inn.push([k, v]); return b; },
    single: () => Promise.resolve({ data: run()[0] ?? null, error: null }),
    maybeSingle: () => Promise.resolve({ data: run()[0] ?? null, error: null }), then: (a: any, c: any) => Promise.resolve({ data: run(), error: null }).then(a, c) };
  return b;
}
const events: Row[] = [];
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
require.cache[dbPath]!.exports = { db: () => ({ from: q }), must: (r: any) => r.data, rpc: async (fn: string, a: Row) => { if (fn === "emit_event") events.push(a); return null; } };
const tools: Record<string, (a: any, keys: string[]) => Promise<any>> = {};
const { registerSend } = require("../src/lib/mcp/send");
registerSend({ registerTool: (name: string, def: any, cb: any) => { tools[name] = (a, keys) => cb(def.inputSchema.parse(a), { http: { authInfo: { extra: { tok: { workspaceId: "w", tokenId: "t", accountId: "acc", keys: new Set(keys) } } } } }); } });
const body = (r: any) => JSON.parse(r.content[0].text);
const W = ["send.write"];
const snap = () => JSON.stringify(T);
// 거절: 오류 코드가 돌아오고 표와 이벤트가 그대로여야 한다
const refused = async (name: string, args: Row, error: string, m: string) => {
  const before = snap(), n = events.length;
  const r = await tools[name](args, W);
  ok(!!r.isError && body(r).error === error && snap() === before && events.length === n, m);
};
(async () => {
  const base = { name: "도움", local_part: "help", domain_id: D1, sites: [S1] };
  ok(!!(await tools.list_senders({}, [])).isError, "list_senders: send 키 없으면 거절");
  for (const k of ["send.read", "send.write", "send.deliver"]) ok(!(await tools.list_senders({}, [k])).isError, `list_senders: ${k} 로 읽는다`);
  for (const [name, args] of [["create_sender", base], ["update_sender", { sender_id: OTHER_SENDER }]] as const) {
    const before = snap();
    const r = await tools[name](args, ["send.read", "send.deliver"]);
    ok(!!r.isError && /permission/i.test(r.content[0].text) && snap() === before, `${name}: send.write 없으면 거절`);
  }

  const a = body(await tools.create_sender(base, W));
  ok(a.address === "help@a.com" && a.sites[0] === S1 && !("workspace_id" in a), "create_sender: 만들고 주소를 돌려준다");
  ok(T.workspaces[0].send_sender.from_name === "도움" && T.workspaces[0].send_sender.company === "C", "첫 보내는 사람의 이름은 from_name 에도 쓴다");
  ok(events.at(-1)?.p_type === "workspace.settings_updated" && events.at(-1)?.p_payload.sender_id === a.id, "create_sender: 감사 이벤트");
  const b = body(await tools.create_sender({ ...base, name: "둘째", local_part: "two", sites: [S2] }, W));
  ok(T.workspaces[0].send_sender.from_name === "도움", "둘째 보내는 사람은 from_name 을 바꾸지 않는다");

  const n = events.length;
  const u = body(await tools.update_sender({ sender_id: a.id, name: "새 이름", company: "회사" }, W));
  ok(u.name === "새 이름" && u.company === "회사" && u.address === "help@a.com" && u.sites[0] === S1, "update_sender: 준 칸만 바꾼다");
  ok(T.workspaces[0].send_sender.from_name === "새 이름" && events.length === n + 1, "update_sender: from_name 과 감사 이벤트");
  ok(body(await tools.list_senders({}, ["send.read"])).senders.map((s: Row) => s.id).join() === [a.id, b.id].join(), "list_senders: 토큰 워크스페이스만");

  await refused("create_sender", { ...base, sites: [OTHER_SITE] }, "sender_not_found", "create_sender: 남의 사이트 거절");
  await refused("create_sender", { ...base, sites: [S3, OTHER_SITE] }, "sender_not_found", "create_sender: 섞여 있어도 거절");
  await refused("update_sender", { sender_id: a.id, sites: [OTHER_SITE] }, "sender_not_found", "update_sender: 남의 사이트 거절, 옛 연결 유지");
  await refused("create_sender", { ...base, domain_id: OTHER_DOMAIN, sites: [S3] }, "sender_domain_required", "create_sender: 남의 도메인 거절");
  await refused("update_sender", { sender_id: a.id, domain_id: OTHER_DOMAIN }, "sender_domain_required", "update_sender: 남의 도메인 거절");
  await refused("update_sender", { sender_id: a.id, domain_id: PENDING }, "sender_domain_required", "인증 전 도메인 거절");
  await refused("update_sender", { sender_id: OTHER_SENDER, name: "탈취" }, "sender_not_found", "update_sender: 남의 보내는 사람 거절");
  await refused("create_sender", { ...base, sites: [S1] }, "sender_site_taken", "이미 연결한 사이트 거절");
  await refused("create_sender", { ...base, sites: [S3, U(5)] }, "sender_not_found", "없는 사이트 거절");
  await refused("create_sender", { ...base, local_part: "a b", sites: [S3] }, "sender_invalid", "틀린 주소 거절");
  T.widgets.push({ id: U(6), workspace_id: "w" });
  await refused("create_sender", { ...base, sites: [S3, U(6)] }, "sender_forbidden", "Free 는 사이트 묶음 거절");
  console.log("mcp-senders ok");
})().catch((e) => { console.error(e); process.exit(1); });
