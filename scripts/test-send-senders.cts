// 보내는 사람 규칙 시험(db 를 메모리 가짜로). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-send-senders.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
type Row = Record<string, any>;
const T: Record<string, Row[]> = {
  workspaces: [{ id: "free", plan: "free", send_sender: { name: "옛이름" }, send_from_local: "hi", send_domain_id: "d1" }, { id: "pt", plan: "partner" }, { id: "bz", plan: "business" }, { id: "pk", plan: "free", workspace_app_packs: [{ pack: "send" }] }],
  send_mail_domains: [{ id: "d1", workspace_id: "free", domain: "a.com", status: "verified" }, { id: "d2", workspace_id: "free", domain: "b.com", status: "pending" }, { id: "d3", workspace_id: "pt", domain: "p.com", status: "verified" }, { id: "d4", workspace_id: "bz", domain: "bz.com", status: "verified" }, { id: "d5", workspace_id: "pk", domain: "pk.com", status: "verified" }],
  send_senders: [], send_sender_sites: [],
  widgets: Object.entries({ free: ["w1", "w2", "w3"], pk: ["k1", "k2"], bz: ["b1", "b2"], pt: ["w2", "w3", "w8", "w9"] }).flatMap(([workspace_id, ids]) => ids.map((id) => ({ id, workspace_id }))),
};
let seq = 0;
function q(table: string) {
  let op = "select", patch: any; const f: [string, any][] = []; const inn: [string, any[]][] = [];
  const run = () => {
    const rows = T[table].filter((r) => f.every(([k, v]) => r[k] === v) && inn.every(([k, v]) => v.includes(r[k])));
    if (op === "insert") { const a = (Array.isArray(patch) ? patch : [patch]).map((p: Row) => ({ id: "s" + ++seq, ...p })); T[table].push(...a); return a; }
    if (op === "update") { rows.forEach((r) => Object.assign(r, patch)); return rows; }
    if (op === "delete") { T[table] = T[table].filter((r) => !rows.includes(r)); return rows; }
    return rows;
  };
  const b: any = { select: () => b, order: () => b, insert: (v: any) => { op = "insert"; patch = v; return b; }, update: (v: Row) => { op = "update"; patch = v; return b; }, delete: () => { op = "delete"; return b; },
    eq: (k: string, v: any) => { f.push([k, v]); return b; }, in: (k: string, v: any[]) => { inn.push([k, v]); return b; },
    maybeSingle: () => Promise.resolve({ data: run()[0] ?? null, error: null }), then: (a: any, c: any) => Promise.resolve({ data: run(), error: null }).then(a, c) };
  return b;
}
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
require.cache[dbPath]!.exports = { db: () => ({ from: q }), must: (r: any) => r.data };
const { createSender, updateSender, deleteSender, listSenders } = require("../src/lib/send-senders");
const code = async (p: Promise<unknown>) => { try { await p; return "none"; } catch (e) { return (e as Error).message; } };
(async () => {
  ok((await listSenders("free"))[0]?.address === "hi@a.com", "새 행이 없으면 옛 send_sender 와 send_from_local 로 폴백한다");
  ok(await code(createSender("free", { name: "a", local_part: "hello", domain_id: "d2", sites: ["w1"] })) === "sender_domain_required", "verified 아닌 도메인은 domain_required");
  const s = await createSender("free", { name: "도움", local_part: "Hello", domain_id: "d1", sites: ["w1"] });
  ok(s.address === "hello@a.com" && s.sites[0] === "w1", "verified 도메인으로 만들고 주소를 합친다");
  ok((await listSenders("free"))[0].id === s.id, "새 행이 있으면 폴백하지 않는다");
  ok(await code(createSender("free", { name: "b", local_part: "x", domain_id: "d1", sites: ["w1"] })) === "sender_site_taken", "사이트당 하나");
  ok(await code(createSender("free", { name: "b", local_part: "x", domain_id: "d1", sites: ["w2", "w3"] })) === "sender_forbidden", "Free 는 사이트 둘 이상 묶음 거절");
  ok(await code(createSender("pk", { name: "b", local_part: "x", domain_id: "d5", sites: ["k1", "k2"] })) === "sender_forbidden", "개별팩만 있으면 묶음 거절");
  ok(await code(createSender("bz", { name: "b", local_part: "x", domain_id: "d4", sites: ["b1", "b2"] })) === "none", "Business 는 묶음 허용");
  ok(await code(createSender("free", { name: "b", local_part: "x", domain_id: "d1", sites: ["w2"], channel: "sms" })) === "sender_sms_unavailable", "문자 발신은 거절");
  ok(await code(updateSender("free", s.id, { name: "도움", local_part: "hello", domain_id: "d2", sites: ["w1"] })) === "sender_domain_required", "update 도 verified 만");
  ok(await code(createSender("pt", { name: "p", local_part: "x", domain_id: "d3", sites: ["w2", "w3"] })) === "none", "Partner 는 묶음 허용");
  ok(await code(createSender("pt", { name: "p", local_part: "y", domain_id: "d3", sites: ["w9"], reply_to: "not mail" })) === "sender_invalid", "잘못된 답장 주소는 invalid");
  const f = await createSender("pt", { name: "p", local_part: "z", domain_id: "d3", sites: ["w8"], reply_to: " a@p.com ", company: "회사", footer_address: "", contact: "02" });
  ok(f.reply_to === "a@p.com" && f.company === "회사" && f.footer_address === null && f.contact === "02" && f.address === "z@p.com", "꼬리말 열을 저장하고 빈 문자열은 null 로 둔다");
  ok((await updateSender("pt", f.id, { name: "p", local_part: "z", domain_id: "d3", sites: ["w8"] })).company === "회사", "update 에서 키가 없으면 그대로 둔다");
  ok((await updateSender("pt", f.id, { name: "p", local_part: "z", domain_id: "d3", sites: ["w8"], company: "" })).company === null, "빈 문자열이면 null 로 지운다");
  ok((await updateSender("free", s.id, { name: "새", local_part: "hi", domain_id: "d1", sites: ["w1"] })).name === "새", "update");
  await deleteSender("free", s.id); ok(T.send_senders.every((r) => r.workspace_id !== "free"), "delete");
})();
