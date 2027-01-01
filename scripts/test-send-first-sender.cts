// 맨 처음 만든 보내는 사람의 네 칸과 워크스페이스 공통 값(send_sender)이 함께 움직이는지 본다(db 를 메모리 가짜로, 화면은 서버 렌더링).
// 실행: npx -y tsx scripts/test-send-first-sender.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
type Row = Record<string, any>;
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const S1 = U(1), S2 = U(2), D1 = U(11);
const COMMON = { from_name: "옛이름", reply_to: "old@a.com", company: "옛상호", address: "옛주소", contact: "옛연락처", unsub_text: "안내", btn_color: "#000000" };
const T: Record<string, Row[]> = {
  workspaces: [], send_senders: [], send_sender_sites: [],
  widgets: [{ id: S1, workspace_id: "w" }, { id: S2, workspace_id: "w" }],
  send_mail_domains: [{ id: D1, workspace_id: "w", domain: "a.com", status: "verified" }],
};
const reset = () => { T.workspaces = [{ id: "w", plan: "free", send_sender: { ...COMMON } }]; T.send_senders = []; T.send_sender_sites = []; };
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
const stub = (path: string, exports: unknown) => { const p = require.resolve(path); require.cache[p] = { id: p, filename: p, loaded: true, exports } as never; };
stub("server-only", {});
stub("next/cache", { revalidatePath: () => {} });
stub("next/navigation", { useRouter: () => ({ refresh: () => {} }) });
require("../src/lib/db");
stub("../src/lib/db", { db: () => ({ from: q }), must: (r: any) => r.data, rpc: async () => null });
stub("../src/lib/settings", { settingsCtx: async () => ({ workspace: { id: "w" }, account: { id: "acc" } }) });
const ITEM = "../src/app/console/[ws]/settings/app/[app]/[item]";
const { saveSenderCard, deleteSenderCard } = require(`${ITEM}/actions`);
// 서버 렌더링은 클릭할 수 없어, 고른 사람(첫 useState)과 폼의 사이트(셋째 useState)를 바꿔 끼운다
let at: { sel: string; sites?: string[] } | null = null;
let nth = 0;
const React = require("react");
const realState = React.useState;
React.useState = (init: any) => {
  const n = ++nth;
  if (at && n === 1) return realState(at.sel);
  if (at?.sites && n === 3) return realState({ ...init(), sites: at.sites });
  return realState(init);
};
const SendSenders = require(`${ITEM}/SendSenders`).default;
const { foreignValues } = require("../src/lib/send-blocks");
const { listSenders } = require("../src/lib/send-senders");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { t } = require("../src/lib/i18n");
const tools: Record<string, (a: any) => Promise<any>> = {};
const { registerSend } = require("../src/lib/mcp/send");
registerSend({ registerTool: (name: string, def: any, cb: any) => { tools[name] = (a) => cb(def.inputSchema.parse(a), { http: { authInfo: { extra: { tok: { workspaceId: "w", tokenId: "t", accountId: "acc", keys: new Set(["send.write"]) } } } } }); } });

const common = () => T.workspaces[0].send_sender as Row;
const foot = () => [common().reply_to, common().company, common().address, common().contact];
const kept = () => common().unsub_text === "안내" && common().btn_color === "#000000";
const base = { name: "도움", local_part: "help", domain_id: D1, sites: [S1] };
const card = (p: Row = {}) => ({ ...base, unsub_text: "안내", ...p });
const save = async (p: Row) => { const r = await saveSenderCard("w", p); ok(r.ok, `콘솔 저장 성공(${r.code ?? ""})`); };
const mcp = async (name: string, a: Row) => { const r = await tools[name](a); ok(!r.isError, `${name} 성공`); return JSON.parse(r.content[0].text); };
const same = (a: unknown[], b: unknown[]) => JSON.stringify(a) === JSON.stringify(b);

// 화면 첫 렌더의 입력값: [답장 주소, 상호, 주소, 연락처]
const screen = async (locale = "ko", multiSite = false) => {
  nth = 0;
  const senders = (await listSenders("w")).map((x: Row) => ({ id: x.id, name: x.name, local_part: x.local_part, domain_id: x.domain_id, sites: x.sites, reply_to: x.reply_to ?? "", company: x.company ?? "", footer_address: x.footer_address ?? "", contact: x.contact ?? "", legacy: x.legacy }));
  const c = common();
  const html: string = renderToStaticMarkup(createElement(SendSenders, { ws: "w", locale, multiSite, manage: true, partner: false, sites: [{ id: S1, name: "가", icon: null }], domains: [{ id: D1, domain: "a.com", verified: true }], senders,
    extra: { company: c.company ?? "", address: c.address ?? "", contact: c.contact ?? "", reply_to: c.reply_to ?? "", unsub_text: c.unsub_text ?? "" } }));
  const val = (re: RegExp) => html.match(re)?.[0].match(/ value="([^"]*)"/)?.[1] ?? "";
  const reply = val(/<input[^>]*type="email"[^>]*>/);
  const rest = [...html.matchAll(/<input class="q-input(?: q-num)?"[^>]*>/g)].map((m) => m[0]).filter((s) => /maxLength="(100|200)"/i.test(s)).map((s) => s.match(/ value="([^"]*)"/)?.[1] ?? "");
  return { html, values: [reply, ...rest] };
};

(async () => {
  // 콘솔: 만들기와 고치기
  reset();
  await save(card({ reply_to: "a@a.com", company: "상호", address: "", contact: "02" }));
  ok(same(foot(), ["a@a.com", "상호", undefined, "02"]) && kept(), "콘솔 만들기: 네 항목이 공통 값에 저장되고 빈 값은 지워진다");
  const first = T.send_senders[0].id;
  await save(card({ id: first, company: "", address: "주소" }));
  ok(same(foot(), ["a@a.com", undefined, "주소", "02"]) && kept(), "콘솔 고치기: 들어온 항목만 바뀐다");

  // 둘째 사람
  const before = foot();
  await save(card({ local_part: "two", sites: [S2], reply_to: "b@a.com", company: "둘", address: "둘", contact: "둘" }));
  ok(same(foot(), before), "콘솔: 둘째 사람 만들기는 공통 값을 바꾸지 않는다");
  const second = T.send_senders[1].id;
  await save(card({ id: second, local_part: "two", sites: [S2], reply_to: "", company: "", address: "", contact: "" }));
  ok(same(foot(), before), "콘솔: 둘째 사람 고치기는 공통 값을 바꾸지 않는다");
  await mcp("update_sender", { sender_id: second, company: "셋", contact: null });
  ok(same(foot(), before), "MCP: 둘째 사람 고치기는 공통 값을 바꾸지 않는다");

  // MCP
  reset();
  const a = await mcp("create_sender", { ...base, company: "엠", footer_address: "" });
  ok(same(foot(), ["old@a.com", "엠", undefined, "옛연락처"]) && kept(), "create_sender: 들어온 항목만 저장하고 빈 값은 지운다");
  await mcp("update_sender", { sender_id: a.id, footer_address: "새주소", contact: null });
  ok(same(foot(), ["old@a.com", "엠", "새주소", undefined]), "update_sender: 들어온 항목만 저장하고 null 은 지운다");
  await mcp("create_sender", { ...base, local_part: "two", sites: [S2], company: "둘" });
  ok(common().company === "엠", "create_sender: 둘째 사람은 공통 값을 바꾸지 않는다");

  // 화면: 보내는 사람이 없을 때, legacy, 맨 처음 사람. 그대로 저장해도 공통 값이 남는다
  const all = [COMMON.reply_to, COMMON.company, COMMON.address, COMMON.contact];
  const submit = async (values: string[], id?: string) => save(card({ id, reply_to: values[0], company: values[1], address: values[2], contact: values[3] }));
  for (const legacy of [false, true]) {
    reset();
    if (legacy) T.workspaces[0].send_domain_id = D1;
    const s = await screen();
    ok(same(s.values, all), `${legacy ? "legacy" : "처음 만드는 폼"}: 공통 값이 입력값으로 채워진다`);
    await submit(s.values, legacy ? "legacy" : undefined);
    ok(same(foot(), all) && T.send_senders.length === 1, "그대로 저장해도 공통 값이 남는다");
  }
  reset();
  await mcp("create_sender", base);
  T.send_senders[0].company = "자기상호";
  const s = await screen();
  ok(same(s.values, [COMMON.reply_to, "자기상호", COMMON.address, COMMON.contact]), "맨 처음 사람: 자기 값이 있으면 그 값, 없으면 공통 값");
  await submit(s.values, T.send_senders[0].id);
  ok(same(foot(), [COMMON.reply_to, "자기상호", COMMON.address, COMMON.contact]), "그대로 저장해도 공통 값이 지워지지 않는다");
  for (const l of ["ko", "en"]) ok((await screen(l)).html.includes(t(l, "settings.app.sdr.firstNote").replace(/'/g, "&#x27;")), `맨 처음 사람 폼의 안내(${l})`);

  // 삭제
  reset();
  await save(card({ reply_to: "a@a.com", company: "상호", address: "주소", contact: "" }));
  await save(card({ local_part: "two", sites: [S2], company: "상호" }));
  common().address = "따로 고친 주소"; common().contact = "따로 적은 연락처";
  await deleteSenderCard("w", T.send_senders[1].id);
  ok(common().company === "상호", "둘째 사람 삭제는 공통 값을 바꾸지 않는다");
  await deleteSenderCard("w", T.send_senders[0].id);
  ok(same(foot(), [undefined, undefined, "따로 고친 주소", "따로 적은 연락처"]) && kept(), "맨 처음 사람 삭제: 같은 값만 지우고 다른 값은 남긴다");

  // 공통 값이 쓰이지 않는 폼: 흐린 글자와 "공통 값으로 나가요" 안내가 없다
  const esc = (l: string, k: string) => t(l, `settings.app.sdr.${k}`).replace(/'/g, "&#x27;").replace(/"/g, "&quot;");
  const holders = (html: string) => [...html.matchAll(/ placeholder="([^"]*)"/g)].map((m) => m[1]);
  const check = async (label: string, state: typeof at, multiSite: boolean, note: string) => {
    at = state;
    for (const l of ["ko", "en"]) {
      const { html } = await screen(l, multiSite);
      const shown = ["companyNote", "ownNote", "firstNote", "note"].filter((k) => html.includes(`>${esc(l, k)}</p>`));
      const want = note === "companyNote" ? [COMMON.reply_to, COMMON.company, COMMON.address, COMMON.contact] : [];
      ok(same(shown, [note]) && same(holders(html), want), `${label}(${l}): ${note}, 흐린 글자 ${want.length}개`);
    }
    at = null;
  };
  ok(!foreignValues([], [], S2) && !foreignValues([S2], [], S2) && foreignValues([S1], [], S2) && foreignValues([], [S1], S2) && !foreignValues([], [S2], S2), "foreignValues 판정");
  // 첫 사람 F 와 둘째 사람. fs, ss 는 각자의 연결 사이트
  const two = (fs: string[], ss: string[], fDomain = D1) => {
    reset();
    T.send_senders = [{ id: "f", workspace_id: "w", name: "첫", local_part: "help", domain_id: fDomain }, { id: "s", workspace_id: "w", name: "둘", local_part: "two", domain_id: D1 }];
    T.send_sender_sites = [...fs.map((widget_id) => ({ workspace_id: "w", sender_id: "f", widget_id })), ...ss.map((widget_id) => ({ workspace_id: "w", sender_id: "s", widget_id }))];
  };
  two([S1], [S2]);
  await check("F 가 다른 사이트에 연결된 둘째 사람", { sel: "s" }, true, "ownNote");
  await check("고른 사이트 중 하나라도 해당", { sel: "s", sites: [S1, S2] }, true, "ownNote");
  await check("고르기 전의 새 폼", { sel: "new" }, true, "ownNote");
  await check("F 의 사이트를 고른 새 폼", { sel: "new", sites: [S1] }, true, "companyNote");
  await check("사이트가 하나", { sel: "s" }, false, "companyNote");
  await check("맨 처음 사람, 고른 사이트 있음", { sel: "f" }, true, "note");
  await check("맨 처음 사람, 사이트가 하나", { sel: "f" }, false, "firstNote");
  two([], [S2], "unverified");
  await check("F 는 연결 없고 V 의 사이트", { sel: "s" }, true, "companyNote");
  await check("F 에게 사이트가 없는 새 폼", { sel: "new" }, true, "companyNote");
  await check("F 는 연결 없고 V 가 아닌 사이트", { sel: "new", sites: [S1] }, true, "ownNote");
  await check("맨 처음 사람, 고른 사이트 없음", { sel: "f" }, true, "firstNote");
  console.log("send-first-sender ok");
})().catch((e) => { console.error(e); process.exit(1); });
