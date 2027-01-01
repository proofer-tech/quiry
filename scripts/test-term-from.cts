// 약관 메일(변경 고지, 처리 결과, 재확인)의 From: 인증 도메인 유무와 사이트 설정에 따른 주소, term.quiry.me 의 tenant 연결, 일시중지(db 를 메모리 가짜로, SES 는 주입한 가짜).
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-term-from.cts
process.env.PUBLIC_BASE_URL ??= "https://quiry.me";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
type Row = Record<string, any>;
const WS = (id: string, extra: Row = {}): Row => ({ id, slug: id, name: "워크스페이스", plan: "free", plan_override: null, hide_brand: false, send_paused: false, send_pause_reason: null, locked_at: null, ses_tenant_name: null, send_domain_id: null, send_from_local: null,
  settings: null, send_sender: { company: "회사", reply_to: "help@w.com", from_name: "기본 이름", contact: "010-0000-0000" }, workspace_app_packs: [], ...extra });
const T: Record<string, Row[]> = { workspaces: [], send_mail_domains: [], send_senders: [], send_sender_sites: [], widgets: [], claimables: [], sends: [], send_recipients: [], send_suspensions: [], contacts: [], contact_identities: [], consent_items: [], plan_table: [] };
let short = 0;
function q(table: string) {
  const f: ((r: Row) => boolean)[] = [];
  let upd: Row | null = null;
  const run = () => (T[table] ?? []).filter((x) => f.every((g) => g(x)));
  const b: any = {
    select: () => b, order: () => b, limit: () => b, or: () => b, not: () => b,
    eq: (k: string, v: any) => { f.push((r) => r[k] === v); return b; }, in: (k: string, v: any[]) => { f.push((r) => v.includes(r[k])); return b; },
    is: (k: string, v: any) => { f.push((r) => (r[k] ?? null) === v); return b; }, update: (p: Row) => { upd = p; return b; },
    single: () => Promise.resolve({ data: run()[0], error: null }), maybeSingle: () => Promise.resolve({ data: run()[0] ?? null, error: null }),
    then: (a: any, c: any) => { if (upd) run().forEach((r) => Object.assign(r, upd)); return Promise.resolve({ data: run(), count: run().length, error: null }).then(a, c); },
  };
  return b;
}
const rpc = async (fn: string, a: Row) => {
  if (fn === "cmd_send_begin" || fn === "cmd_send_claim") return true;
  if (fn === "credit_short") return short;
  if (fn === "cmd_send_mark") { T.send_recipients.find((x) => x.id === a.p_recipient)!.status = a.p_status; }
  return 0;
};
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
require.cache[dbPath]!.exports = { db: () => ({ from: q }), must: (r: any) => r.data, rpc, readIn: async (ids: any[], make: (p: any[]) => any) => (await make(ids)).data };
const { dispatchSend, noticeFromSite, renderNotice, loadSendWs, termTenant, TERM_RETRY_SEC } = require("../src/lib/send-data");
const { queueChangeNotice } = require("../src/lib/term-notify");
const { saveTerm } = require("../src/lib/term-save");
const { groupFrom } = require("../src/lib/send-data");
const { previewNotice } = require("../src/lib/term-notify");

const TERM = "noreply@term.quiry.me";
let ensured: string[] = [], ensureFail = false;
termTenant.ensure = async (ws: string) => { if (ensureFail) throw new Error("link down"); ensured.push(ws); return `ws-${ws}`; };
let n = 0;
const send = async (ws: string, kind: string | null, widget: string | null) => {
  const id = `s${++n}`;
  T.sends.push({ id, workspace_id: ws, group_kind: kind, widget_id: widget, status: "sending", subject: "제목", preheader: "", purpose: kind ? null : "general", blocks: [{ type: "p", runs: [{ text: "본문" }] }], links: {}, carried_at: null, deleted_at: null });
  T.send_recipients.push({ id: `r${n}`, send_id: id, contact_id: null, email: "a@t.test", name: "a", attempts: 0, status: "queued", subject: null, blocks: null });
  const mails: Row[] = [], delays: number[] = [];
  const res = await dispatchSend(id, async (m: any) => { mails.push(m); return { id: "m" }; }, async (_i: string, d: number) => { delays.push(d); });
  return { id, res, mail: mails[0] as Row | undefined, delays, status: T.send_recipients.find((r) => r.send_id === id)!.status };
};
const from = (m?: Row) => m?.from.match(/<(.*)>/)?.[1];
const KINDS = ["change", "result", "reconfirm"];

(async () => {
  T.workspaces.push(WS("none"), WS("own", { send_domain_id: "d1", ses_tenant_name: "ws-own" }), WS("tmp", { slug: "tmp-1" }));
  T.send_mail_domains.push({ id: "d1", workspace_id: "own", domain: "w.com", status: "verified" });
  T.widgets.push({ id: "g1", workspace_id: "own", name: "blog" }, { id: "g2", workspace_id: "own", name: "shop" }, { id: "gn", workspace_id: "none", name: "n" });
  T.claimables.push({ workspace_id: "tmp", expires_at: "2999-01-01T00:00:00Z", claimed_at: null, retired_at: null });

  for (const kind of KINDS) {
    const a = await send("none", kind, null), b = await send("none", kind, "gn"), c = await send("own", kind, "g1");
    ok(from(a.mail) === TERM && from(b.mail) === TERM && a.mail!.tenant === "ws-none" && a.mail!.replyTo === "help@w.com", `${kind}: 인증 도메인이 없으면 term 주소로, 연결 함수가 돌려준 tenant 로 나간다`);
    ok(from(c.mail) === "noreply@w.com" && c.mail!.tenant === "ws-own", `${kind}: 인증 도메인이 있으면 자기 주소 그대로다`);
  }

  ok(!(await saveTerm("own", "acc", { from: { widgetId: "gn", term: true } })).ok && !T.workspaces[1].settings, "다른 워크스페이스의 사이트는 저장하지 않는다");
  ok((await saveTerm("own", "acc", { from: { widgetId: "g1", term: true } })).ok && T.workspaces[1].settings.term.term_from.g1 === true, "무료 요금제도 사이트 하나의 term 주소를 저장한다");
  for (const kind of KINDS) {
    const a = await send("own", kind, "g1"), b = await send("own", kind, "g2");
    ok(from(a.mail) === TERM && a.mail!.tenant === "ws-own" && from(b.mail) === "noreply@w.com", `${kind}: term 을 고른 사이트만 term 주소로 나간다`);
  }
  // 미리보기(변경 고지, 처리 결과, 재확인)의 From 은 실제 발송과 같다
  const load = async () => ({ textId: "t", itemId: "i", itemName: "이용약관", templateKey: null, effectiveOn: "2027-03-01", version: "v1", prevVersion: null, message: null, notifyAt: null, unfavorable: false, slug: "own", wsName: "워크스페이스" });
  const addr = (v?: string | null) => v?.match(/<(.*)>/)?.[1];
  for (const [ws, widget] of [["own", "g1"], ["own", "g2"], ["none", "gn"]]) {
    const pv = await previewNotice(ws, "t", {}, { load, io: { consenters: async () => [], from: () => noticeFromSite(ws, widget) } });
    const sent = (await send(ws, "change", widget)).mail;
    ok(addr(pv.mail.from) === from(sent) && pv.from.address === from(sent), `${ws}/${widget}: 변경 고지 미리보기 From 이 발송과 같다`);
    for (const kind of ["result", "reconfirm"]) {
      const p = await groupFrom(ws, widget, kind);
      ok(p.address === from((await send(ws, kind, widget)).mail), `${ws}/${widget}: ${kind} 미리보기 From 이 발송과 같다`);
    }
  }

  const g = await send("own", null, "g1");
  ok(from(g.mail) === "noreply@w.com", "같은 사이트의 일반 발송은 설정과 상관없이 자기 주소다");
  const g0 = await send("none", null, "gn");
  ok(!g0.mail && g0.status === "failed", "인증 도메인이 없는 일반 발송은 계속 막힌다");
  const ad = (T.sends.push({ id: "ad", workspace_id: "none", group_kind: null, widget_id: null, status: "sending", subject: "광고", preheader: "", purpose: "ad", blocks: [], links: {}, carried_at: null }), T.send_recipients.push({ id: "rad", send_id: "ad", contact_id: null, email: "a@t.test", attempts: 0, status: "queued" }), await dispatchSend("ad", async () => { throw new Error("sent"); }, async () => {}));
  ok(ad === "more" || ad === "done", "광고 발송도 같은 경로를 지난다");
  ok(T.send_recipients.find((r) => r.id === "rad")!.status === "failed", "인증 도메인이 없는 광고 발송은 계속 막힌다");

  const t0 = await send("tmp", "result", null);
  ok(!t0.mail && t0.status === "failed", "임시 워크스페이스는 term 주소로 보내지 못하고 지금처럼 막힌다");

  ensureFail = true;
  const x = await send("none", "change", null);
  ok(x.res === "more" && !x.mail && x.status === "queued" && x.delays.join() === String(TERM_RETRY_SEC), "tenant 연결이 실패하면 받는 사람은 queued 로 두고 간격을 두고 다시 부른다");
  ensureFail = false;

  Object.assign(T.workspaces[0], { send_paused: true, send_pause_reason: "domain_unverified" });
  Object.assign(T.workspaces[1], { send_paused: true, send_pause_reason: "domain_unverified" });
  ok(from((await send("none", "result", null)).mail) === TERM && from((await send("own", "change", "g1")).mail) === TERM, "도메인 인증이 풀려 멈춘 동안에도 term 주소의 약관 메일은 나간다");
  ok((await send("own", "change", "g2")).res === "waiting" && (await send("none", null, null)).res === "waiting", "자기 도메인 고지와 일반 발송은 멈춘 채다");
  T.workspaces[0].send_pause_reason = "SES paused";
  ok((await send("none", "result", null)).res === "waiting", "SES 정지는 막는다");
  T.workspaces[0].send_pause_reason = "domain_unverified";
  T.send_suspensions.push({ id: "sp", workspace_id: "none", released_at: null });
  ok((await send("none", "result", null)).res === "waiting", "위반 정지는 막는다");
  T.send_suspensions.length = 0; short = 1;
  ok((await send("none", "result", null)).res === "waiting", "크레딧이 모자라면 막는다");
  short = 0;
  Object.assign(T.workspaces[0], { send_paused: false }); Object.assign(T.workspaces[1], { send_paused: false });

  // 연결한 보내는 사람의 도메인 인증이 풀려 term 주소로 나갈 때는 그 사람의 이름과 답장 주소
  T.send_senders.push({ id: "p", workspace_id: "none", name: "담당자", local_part: "care", domain_id: "dead", reply_to: "care@x.com" });
  T.send_sender_sites.push({ workspace_id: "none", sender_id: "p", widget_id: "gn" });
  const f = await noticeFromSite("none", "gn");
  const s = await send("none", "result", "gn");
  ok(f.term && f.linked && f.address === TERM && s.mail!.replyTo === "care@x.com" && s.mail!.from.includes(Buffer.from("담당자").toString("base64")), "풀린 보내는 사람의 이름과 답장 주소를 term 주소에 쓴다");
  ok(renderNotice(await loadSendWs("none"), f, { subject: "s", blocks: [] }).from === `담당자 <${TERM}>`, "미리보기 From 도 같다");

  // 변경 고지 본문의 거부 연락처
  const body = async (ws: string, widget: string) => {
    let blocks = "";
    await queueChangeNotice(ws, { type: "system" }, { textId: "t", itemId: "i", itemName: "이용약관", site: "s", effectiveOn: "2027-03-01", templateKey: null, sendAt: new Date() },
      { consenters: async () => [{ contact_id: "c", email: "a@t.test" }], from: () => noticeFromSite(ws, widget), add: async (_w: string, _a: unknown, i: any) => { blocks = JSON.stringify(i.items[0].blocks); return { send_id: "x", created: true, added: 1 }; }, record: async () => ({}) });
    return blocks;
  };
  const w = T.workspaces[1];
  ok((await body("own", "g1")).includes("help@w.com"), "term 주소 고지: 답장 주소를 먼저 쓴다");
  w.send_sender = { contact: "010-0000-0000" };
  const c1 = await body("own", "g1");
  ok(c1.includes("010-0000-0000") && !c1.includes(TERM), "term 주소 고지: 답장 주소가 없으면 꼬리말 연락처다");
  ok((await body("own", "g2")).includes("noreply@w.com"), "자기 도메인 고지는 지금처럼 답장 주소, 보내는 주소 순이다");
  w.send_sender = {};
  ok((await body("own", "g1")).includes(TERM), "둘 다 없을 때만 보내는 주소를 쓴다");

  ok((await saveTerm("own", "acc", { from: { widgetId: "g1", term: false } })).ok && !("g1" in w.settings.term.term_from), "자기 도메인으로 되돌리면 값을 지운다");
})().catch((e) => { console.error(e); process.exit(1); });
