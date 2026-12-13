// 센드 발송사 선택과 일시중지 시험(db 를 가짜로 바꿔 끼운다). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-send-provider.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const state = { ws: { send_provider: "resend", send_paused: false } as Record<string, unknown>, rpcs: [] as string[] };
const q = (table: string) => {
  const b: Record<string, unknown> = {};
  for (const k of ["select", "eq", "is", "order", "limit"]) b[k] = () => b;
  b.maybeSingle = b.single = async () => ({ data: table === "workspaces" ? state.ws : { id: "s1", workspace_id: "w1" }, error: null });
  return b;
};
const dbPath = require.resolve("../src/lib/db");
require("../src/lib/db");
require.cache[dbPath]!.exports = {
  db: () => ({ from: q }), must: (r: { data: unknown }) => r.data,
  rpc: async (n: string) => { state.rpcs.push(n); return false; },
};
(async () => {
  const m = require("../src/lib/send-data");
  ok(m.providerDeliver("ses") === m.PROVIDERS.ses && m.providerDeliver("resend") === m.PROVIDERS.resend && m.providerDeliver(null) === m.PROVIDERS.resend, "send_provider 값으로 구현을 고른다(없으면 resend)");
  let err = ""; try { await m.PROVIDERS.ses({}); } catch (e) { err = (e as Error).message; }
  ok(err === "ses_not_implemented", "ses 구현은 호출 시 미구현 오류");
  state.ws = { send_provider: "ses", send_paused: true };
  ok((await m.dispatchSend("s1")) === "waiting" && state.rpcs.length === 0, "send_paused 면 발송 없이 waiting, 발송 행(cmd_send_begin)을 건드리지 않는다");
  state.ws = { send_provider: "resend", send_paused: false };
  await m.dispatchSend("s1");
  ok(state.rpcs[0] === "cmd_send_begin", "일시중지가 아니면 기존대로 진행한다");
})();
