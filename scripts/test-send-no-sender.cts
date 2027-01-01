// 일반, 광고 발송: 보내는 사람을 연결하지 않은 사이트의 발송이 다른 사이트 주소로 나가지 않는지 본다(db 를 메모리 가짜로, SES 는 주입한 가짜).
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-send-no-sender.cts
process.env.PUBLIC_BASE_URL ??= "https://quiry.me";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
type Row = Record<string, any>;
const WS = (id: string): Row => ({ id, slug: id, name: "워크스페이스", plan: "free", plan_override: null, hide_brand: false, send_paused: false, locked_at: null, ses_tenant_name: null, send_domain_id: null, send_from_local: null,
  settings: { services: { send: true, term: true } }, send_sender: { from_name: "알파이름", company: "알파회사", address: "알파주소", contact: "알파연락처" }, mail_reply_to: null, workspace_app_packs: [], theme: null });
const site = (ws: string, id: string) => ({ id: `${ws}${id}`, workspace_id: ws, name: id, display_name: id });
// w: 사이트 a, b 와 a 에 연결한 보내는 사람 1명. n: 연결 없음. o: 사이트 하나
const T: Record<string, Row[]> = {
  workspaces: [WS("w"), WS("n"), WS("o")],
  widgets: [site("w", "a"), site("w", "b"), site("n", "a"), site("n", "b"), site("o", "a")],
  send_mail_domains: ["w", "n", "o"].map((w) => ({ id: `d-${w}`, workspace_id: w, domain: "alpha.test", status: "verified" })),
  send_senders: ["w", "n", "o"].map((w) => ({ id: `f-${w}`, workspace_id: w, local_part: "alpha", domain_id: `d-${w}` })),
  send_sender_sites: ["w", "o"].map((w) => ({ workspace_id: w, sender_id: `f-${w}`, widget_id: `${w}a` })),
  memberships: ["w", "n", "o"].map((w) => ({ workspace_id: w, status: "active", accounts: { email: "me@t.test" } })),
  sends: [], send_recipients: [], send_suspensions: [], contacts: [], contact_identities: [], claimables: [], plan_table: [],
};
function q(table: string) {
  const f: ((r: Row) => boolean)[] = [];
  let lim = Infinity;
  const run = () => (T[table] ?? []).filter((x) => f.every((g) => g(x))).slice(0, lim);
  const b: any = {
    select: () => b, order: () => b, limit: (n: number) => { lim = n; return b; }, or: () => b, not: () => b,
    eq: (k: string, v: any) => { f.push((r) => r[k] === v); return b; }, in: (k: string, v: any[]) => { f.push((r) => v.includes(r[k])); return b; },
    is: (k: string, v: any) => { f.push((r) => (r[k] ?? null) === v); return b; },
    single: () => Promise.resolve({ data: run()[0], error: null }), maybeSingle: () => Promise.resolve({ data: run()[0] ?? null, error: null }),
    then: (a: any, c: any) => Promise.resolve({ data: run(), count: run().length, error: null }).then(a, c),
  };
  return b;
}
const calls: [string, Row][] = [];
const byId = (table: string, id: string) => T[table].find((x) => x.id === id)!;
const rpc = async (fn: string, a: Row) => {
  calls.push([fn, a]);
  if (fn === "cmd_send_begin") { const s = byId("sends", a.p_id); if (!["scheduled", "sending"].includes(s.status)) return false; s.status = "sending"; return true; }
  if (fn === "cmd_send_claim") return true;
  if (fn === "cmd_send_mark") Object.assign(byId("send_recipients", a.p_recipient), { status: a.p_status, error: a.p_error });
  if (fn === "cmd_send_finish") byId("sends", a.p_id).status = "sent";
  if (fn === "cmd_send_cancel") byId("sends", a.p_id).status = "draft";
  return 0;
};
const stub = (path: string, exports: Row) => { const p = require.resolve(path); require.cache[p] = { id: p, filename: p, loaded: true, exports } as never; };
require("../src/lib/db");
stub("../src/lib/db", { db: () => ({ from: q, rpc: async (fn: string, a: Row) => { await rpc(fn, a); return { error: null }; } }), must: (r: any) => r.data, rpc, readIn: async (ids: any[], make: (p: any[]) => any) => (await make(ids)).data });
const { dispatchSend, confirmSend, sendTest } = require("../src/lib/send-data");

let n = 0;
const make = (ws: string, widget: string | null, status: string, purpose = "general"): string => {
  const id = `s${++n}`;
  T.sends.push({ id, workspace_id: ws, group_kind: null, widget_id: widget, status, subject: "제목", preheader: "", purpose, blocks: [{ type: "p", runs: [{ text: "본문" }] }], audience: {}, links: {}, carried_at: null, deleted_at: null, scheduled_at: "2026-01-01T00:00:00Z" });
  T.send_recipients.push({ id: `r${n}`, send_id: id, contact_id: null, email: "a@t.test", name: "a", attempts: 0, status: "queued", subject: null, blocks: null });
  return id;
};
const run = async (id: string) => { const mails: any[] = []; await dispatchSend(id, async (m: any) => { mails.push(m); return { id: "m" }; }, async () => {}); return mails; };
const codeOf = (p: Promise<unknown>) => p.then(() => "ok", (e: any) => e.code ?? e.message);
const tested = async (ws: string, widget: string | null) => { const mails: any[] = []; const code = await codeOf(sendTest(ws, make(ws, widget, "draft"), ["me@t.test"], "ko", async (m: any) => { mails.push(m); return { id: "m" }; })); return { code, mails }; };

(async () => {
  for (const purpose of ["general", "ad"]) {
    ok((await codeOf(confirmSend("w", { type: "system" }, make("w", "wb", "draft", purpose), null, async () => {}))) === "sender_required", `확정 거절(${purpose})`);
  }
  const t = await tested("w", "wb");
  ok(t.code === "sender_required" && !t.mails.length, "시험 발송 거절");

  const s = make("w", "wb", "scheduled");
  calls.length = 0;
  ok(!(await run(s)).length, "예약 실행 때 한 통도 나가지 않는다");
  const cancel = calls.find(([fn]) => fn === "cmd_send_cancel")?.[1];
  ok(byId("sends", s).status === "draft" && cancel?.p_reason === "sender_required", "예약은 임시 저장으로 돌아가고 이유가 남는다");

  const mid = make("w", "wb", "sending");
  ok(!(await run(mid)).length, "보내는 중이던 발송의 남은 사람에게도 나가지 않는다");
  const rec = T.send_recipients.find((r) => r.send_id === mid)!;
  ok(rec.status === "skipped" && rec.error === "sender_required" && byId("sends", mid).status === "sent", "남은 사람은 이유와 함께 건너뛰고 발송이 끝난다");

  for (const [ws, widget, why] of [["w", null, "사이트를 고르지 않은 발송"], ["w", "wa", "첫 보내는 사람이 연결된 사이트"], ["n", "nb", "연결이 하나도 없는 워크스페이스"], ["o", "oa", "사이트 하나"]] as const) {
    const m = await run(make(ws, widget, "scheduled"));
    ok(m.length === 1 && m[0].from.endsWith("<alpha@alpha.test>"), `${why}: 예약 발송은 전과 같다`);
    const r = await tested(ws, widget);
    ok(r.code === "ok" && r.mails.length === 1, `${why}: 시험 발송은 전과 같다`);
  }
  process.exit(0);
})();
