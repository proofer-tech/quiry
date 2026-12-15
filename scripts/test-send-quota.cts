// SES 하루 한도 이월과 시스템 메일 우선순위 시험(SDK 와 db 를 가짜로). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-send-quota.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const fake = (name: string, exports: unknown) => { const p = require.resolve(name); require(name); require.cache[p]!.exports = exports; };
const sent: Record<string, any>[] = []; let quotaFail = false;
let quota = { max: 100, used: 40 }; // 남은 60 - 시스템 몫 50 = 대량 발송은 10통
fake("@aws-sdk/client-sesv2", {
  SESv2Client: class { send = async (c: { input: Record<string, any>; q?: boolean }) => { if (c.q) { if (quotaFail) throw new Error("denied"); return { SendQuota: { Max24HourSend: quota.max, SentLast24Hours: quota.used } }; } sent.push(c.input); return { MessageId: "m" + sent.length }; }; },
  SendEmailCommand: class { constructor(public input: Record<string, any>) {} },
  GetAccountCommand: class { q = true; input = {}; },
});
fake("@vercel/oidc-aws-credentials-provider", { awsCredentialsProvider: () => async () => ({}) });
const recs = Array.from({ length: 25 }, (_, i) => ({ id: "r" + String(i).padStart(2, "0"), contact_id: null, email: `a${i}@b.co`, name: null, attempts: 0, retry_at: null, status: "queued" }));
const rpcs: [string, any][] = []; const sends: Record<string, any> = { id: "s1", workspace_id: "w1", status: "sending", subject: "s", preheader: "", purpose: "general", blocks: [], links: {}, carried_at: null };
const q = (table: string) => {
  let head = false; const b: any = {};
  for (const k of ["eq", "is", "in", "or", "order", "limit"]) b[k] = () => b;
  b.select = (_c: string, o?: { head?: boolean }) => { head = !!o?.head; return b; };
  const rows = () => table === "send_recipients" ? recs.filter((r) => r.status === "queued") : table === "sends" ? [sends] : table === "workspaces" ? [{ id: "w1", slug: "w", name: "W", plan: "free", settings: {}, send_paused: false, send_domain_id: "d1", send_from_local: "hi" }] : table === "send_mail_domains" ? [{ domain: "x.co" }] : [];
  b.maybeSingle = b.single = async () => ({ data: table === "send_suspensions" ? null : rows()[0] ?? null, error: null });
  b.then = (f: any, e: any) => Promise.resolve(table === "send_recipients" && head ? { count: rows().length, data: null, error: null } : { data: table === "send_recipients" ? rows().slice(0, lim) : rows(), error: null }).then(f, e);
  const lm = b.limit; b.limit = (n: number) => { lim = n; return lm(); };
  return b;
};
let lim = 10;
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
require.cache[dbPath]!.exports = {
  db: () => ({ from: q }), must: (r: { data: unknown }) => r.data,
  rpc: async (n: string, a: any) => { rpcs.push([n, a]); if (n === "cmd_send_claim" || n === "cmd_send_begin") return true; if (n === "cmd_send_mark") recs.find((r) => r.id === a.p_recipient)!.status = a.p_status; if (n === "cmd_send_carry") sends.carried_at = a.p_on ? "now" : null; return null; },
};
(async () => {
  const m = require("../src/lib/send-data");
  m.sesGate.take = async () => 0;
  const enq: number[] = [];
  const r1 = await m.dispatchSend("s1", async () => ({ id: "x" }), async (_id: string, d: number) => { enq.push(d); });
  const done = recs.filter((r) => r.status === "sent").length, left = recs.filter((r) => r.status === "queued").length;
  ok(done === 10 && left === 15, `남은 양(60)에서 시스템 몫(50)을 뺀 10통만 보내고 15명은 queued 로 남는다(보냄 ${done}, 남음 ${left})`);
  ok(r1 === "more" && enq[0] === m.CARRY_DELAY_SEC, "나머지는 이월 지연 뒤에 다시 부른다");
  ok(rpcs.some(([n, a]) => n === "cmd_send_carry" && a.p_on === true) && sends.carried_at, "발송에 이월 표시를 켠다");
  quota = { max: 100, used: 0 }; m.resetQuotaCache(); enq.length = 0;
  const r2 = await m.dispatchSend("s1", async () => ({ id: "x" }), async (_id: string, d: number) => { enq.push(d); });
  ok(r2 === "done" && recs.every((r) => r.status === "sent") && rpcs.some(([n, a]) => n === "cmd_send_carry" && a.p_on === false), "다음 날 한도가 풀리면 남은 사람을 마저 보내고 이월 표시를 끈다");
  // 조회 실패: 마지막 값이 없으면 막지 않되 한 번에 FALLBACK_BATCH 까지만
  m.resetQuotaCache(); quotaFail = true;
  recs.length = 0; for (let i = 0; i < 130; i++) recs.push({ id: "q" + String(i).padStart(3, "0"), contact_id: null, email: `q${i}@b.co`, name: null, attempts: 0, retry_at: null, status: "queued" });
  sends.carried_at = null;
  const r3 = await m.dispatchSend("s1", async () => ({ id: "x" }), async () => {});
  ok(r3 === "more" && recs.filter((r) => r.status === "sent").length === m.FALLBACK_BATCH, `한도 조회 실패는 발송을 막지 않고 ${m.FALLBACK_BATCH}통까지만 보낸다`);
  // 시스템 메일은 같은 카운터를 거치되 대량 발송이 한도를 가득 써도 지연 없이 나간다
  const slots: number[] = [];
  m.sesGate.take = async (limit: number) => { const t = Date.now(), live = slots.filter((x) => x > t - 1050); if (live.length < limit) { slots.push(t); return 0; } return live[0] + 1050 - t; };
  for (let i = 0; i < 12; i++) await m.sesGate.take(12 - 0); // 대량 발송이 자기 몫(14-2=12)을 다 씀
  const mail = require("../src/lib/mail");
  const t0 = Date.now();
  await mail.sendMail({ to: "a@b.co", subject: "login", html: "h", text: "h" });
  const sysMs = Date.now() - t0, before = slots.length;
  ok(sysMs < 300 && slots.length === before && before === 13, `대량 발송이 한도를 채워도 sendMail 은 공유 카운터에서 바로 자리를 얻는다(${sysMs}ms)`);
  const t1 = Date.now();
  await m.PROVIDERS.ses({ to: "a@b.co", from: "f", subject: "s", html: "h", text: "h" });
  ok(Date.now() - t1 > 500, "같은 상황에서 대량 발송 한 통은 창이 비길 때까지 기다린다");
})();
