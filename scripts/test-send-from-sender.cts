// 발송 From 이 보내는 사람(send_senders)의 verified 도메인에서 나오는지 본다(db 를 메모리 가짜로).
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-send-from-sender.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
type Row = Record<string, any>;
const ws = (id: string, extra: Row = {}) => ({ id, slug: id, name: id, plan: "free", hide_brand: false, settings: null, send_sender: null, locked_at: null, ses_tenant_name: null, send_domain_id: null, send_from_local: null, ...extra });
const T: Record<string, Row[]> = {
  workspaces: [ws("ok"), ws("none"), ws("pend"), ws("legacy", { send_domain_id: "dl", send_from_local: "old" })],
  send_mail_domains: [
    { id: "d1", workspace_id: "ok", domain: "withcto.com", status: "verified" },
    { id: "d2", workspace_id: "pend", domain: "wait.com", status: "pending" },
    { id: "dl", workspace_id: "legacy", domain: "legacy.com", status: "verified" },
  ],
  send_senders: [
    { id: "s1", workspace_id: "ok", local_part: "hello", domain_id: "d1" },
    { id: "s2", workspace_id: "pend", local_part: "hi", domain_id: "d2" },
  ],
};
function q(table: string) {
  const f: [string, any][] = [];
  const run = () => T[table].filter((r) => f.every(([k, v]) => r[k] === v));
  const b: any = { select: () => b, order: () => b, eq: (k: string, v: any) => { f.push([k, v]); return b; },
    single: () => Promise.resolve({ data: run()[0], error: null }), maybeSingle: () => Promise.resolve({ data: run()[0] ?? null, error: null }),
    then: (a: any, c: any) => Promise.resolve({ data: run(), error: null }).then(a, c) };
  return b;
}
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
require.cache[dbPath]!.exports = { db: () => ({ from: q }), must: (r: any) => r.data, rpc: async () => null };
const { loadSendWs, fromAddr } = require("../src/lib/send-data");
(async () => {
  const a = await loadSendWs("ok");
  ok(a.send_domain === "withcto.com" && !!a.send_domain, "verified 도메인과 보내는 사람이 있으면 send_domain 이 채워져 domain_required 로 막히지 않는다");
  ok(fromAddr(a) === "hello@withcto.com", "From 은 보내는 사람의 local_part 와 도메인으로 나온다");
  ok((await loadSendWs("none")).send_domain === null, "보내는 사람도 옛 도메인도 없으면 domain_required 대상(null)");
  ok((await loadSendWs("pend")).send_domain === null, "도메인이 verified 가 아니면 domain_required 대상(null)");
  const l = await loadSendWs("legacy");
  ok(fromAddr(l) === "old@legacy.com", "보내는 사람이 없으면 옛 send_domain_id 로 폴백한다");
})();
