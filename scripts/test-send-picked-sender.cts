// 작성 화면에서 고른 보내는 사람이 선택 상태, 시험 발송, 확정 후 발송의 From 과 Reply-To 에 반영되는지 본다(db 를 메모리 가짜로, SES 는 주입한 가짜).
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-send-picked-sender.cts
process.env.PUBLIC_BASE_URL ??= "https://quiry.me";
process.env.SES_FROM_DOMAIN = "shared.test";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
type Row = Record<string, any>;
const WS = (id: string): Row => ({ id, slug: id, name: "워크스페이스", plan: "free", plan_override: null, hide_brand: false, send_paused: false, locked_at: null, ses_tenant_name: null, send_domain_id: null, send_from_local: null,
  settings: { services: { send: true, term: true } }, send_sender: { from_name: "alpha", company: "alpha-co", address: "alpha-addr", contact: "alpha-contact", reply_to: "help@alpha.test" }, mail_reply_to: null, workspace_app_packs: [], theme: null });
const site = (ws: string, id: string) => ({ id: `${ws}${id}`, workspace_id: ws, name: id, display_name: `site-${id}` });
const sender = (ws: string, id: string, more: Row = {}) => ({ id: `${id}-${ws}`, workspace_id: ws, local_part: id, domain_id: `d-${ws}`, name: `${id}-name`, ...more });
// y: 첫 사람 f(a)가 칸을 모두 채웠고 공통 상호, 주소, 연락처는 비었다. z: 첫 사람 f 가 회사만 채웠다
// w: 사이트 a, b, c 와 보내는 사람 f(a), g(b, 칸 채움), h(c, 칸 비움). o: 사이트 하나에 첫 사람이 아닌 g 만 연결. u: g 의 도메인 인증이 풀림. v, x: 첫 사람 f 의 도메인만 인증이 풀림(v 는 f 가 a, g 가 b, x 는 반대)
const T: Record<string, Row[]> = {
  workspaces: [WS("w"), WS("o"), WS("u"), WS("v"), WS("x"), { ...WS("y"), send_sender: { from_name: "alpha", reply_to: "help@alpha.test" } }, WS("z")],
  widgets: [site("w", "a"), site("w", "b"), site("w", "c"), site("o", "a"), site("u", "a"), site("u", "b"), site("v", "a"), site("v", "b"), site("x", "a"), site("x", "b"), site("y", "a"), site("y", "b"), site("z", "a")],
  send_mail_domains: [...["w", "o", "u", "y", "z"].map((w) => ({ id: `d-${w}`, workspace_id: w, domain: "alpha.test", status: "verified" })), { id: "d2-u", workspace_id: "u", domain: "beta.test", status: "pending" },
    ...["v", "x"].flatMap((w) => [{ id: `d-${w}`, workspace_id: w, domain: "alpha.test", status: "pending" }, { id: `d2-${w}`, workspace_id: w, domain: "beta.test", status: "verified" }])],
  send_senders: [sender("w", "f"), sender("w", "g", { reply_to: "re@g.test", company: "g-co", address: "g-addr", contact: "g-contact" }), sender("w", "h"), sender("o", "f"), sender("o", "g"), sender("u", "f"), sender("u", "g", { domain_id: "d2-u" }), sender("y", "f", { reply_to: "re@f.test", company: "f-co", address: "f-addr", contact: "f-contact" }), sender("y", "g"), sender("z", "f", { company: "f-co" }), ...["v", "x"].flatMap((w) => [sender(w, "f"), sender(w, "g", { domain_id: `d2-${w}`, company: "g-co", address: "g-addr", contact: "g-contact" })])],
  send_sender_sites: [["w", "f", "a"], ["w", "g", "b"], ["w", "h", "c"], ["o", "g", "a"], ["u", "f", "a"], ["u", "g", "b"], ["v", "f", "a"], ["v", "g", "b"], ["x", "f", "b"], ["x", "g", "a"], ["y", "f", "a"], ["y", "g", "b"], ["z", "f", "a"]].map(([w, s, a]) => ({ workspace_id: w, sender_id: `${s}-${w}`, widget_id: `${w}${a}` })),
  memberships: ["w", "o", "u", "v", "x", "y", "z"].map((w) => ({ workspace_id: w, status: "active", accounts: { email: "me@t.test" } })),
  sends: [], send_recipients: [], send_suspensions: [], contacts: [], contact_identities: [], claimables: [], plan_table: [],
};
function q(table: string) {
  const f: ((r: Row) => boolean)[] = [];
  let lim = Infinity, patch: Row | null = null;
  const run = () => { const rows = (T[table] ?? []).filter((x) => f.every((g) => g(x))).slice(0, lim); if (patch) rows.forEach((r) => Object.assign(r, patch)); return rows; };
  const b: any = {
    select: () => b, order: () => b, limit: (n: number) => { lim = n; return b; }, or: () => b, not: () => b, range: () => b, gte: () => b, lt: () => b,
    update: (p: Row) => { patch = p; return b; },
    eq: (k: string, v: any) => { f.push((r) => r[k] === v); return b; }, in: (k: string, v: any[]) => { f.push((r) => v.includes(r[k])); return b; },
    is: (k: string, v: any) => { f.push((r) => (r[k] ?? null) === v); return b; },
    single: () => Promise.resolve({ data: run()[0], error: null }), maybeSingle: () => Promise.resolve({ data: run()[0] ?? null, error: null }),
    then: (a: any, c: any) => Promise.resolve({ data: run(), count: run().length, error: null }).then(a, c),
  };
  return b;
}
const byId = (table: string, id: string) => T[table].find((x) => x.id === id)!;
const rpc = async (fn: string, a: Row) => {
  if (fn === "cmd_send_begin") { const s = byId("sends", a.p_id); if (!["scheduled", "sending"].includes(s.status)) return false; s.status = "sending"; return true; }
  if (fn === "cmd_send_claim") return true;
  if (fn === "cmd_send_mark") Object.assign(byId("send_recipients", a.p_recipient), { status: a.p_status, error: a.p_error });
  if (fn === "cmd_send_finish") byId("sends", a.p_id).status = "sent";
  if (fn === "cmd_send_cancel") byId("sends", a.p_id).status = "draft";
  if (fn === "cmd_send_contacts_ensure") return a.p_items.map((i: Row) => ({ email: i.email, contact_id: "c1" }));
  if (fn === "cmd_send_schedule") { byId("sends", a.p_id).status = "scheduled"; for (const i of a.p_items) T.send_recipients.push({ ...i, send_id: a.p_id, attempts: 0, status: "queued", subject: null, blocks: null }); return { recipient_count: a.p_items.length, scheduled_at: "" }; }
  return 0;
};
const stub = (path: string, exports: Row) => { const p = require.resolve(path); require.cache[p] = { id: p, filename: p, loaded: true, exports } as never; };
require("../src/lib/db");
stub("../src/lib/db", { db: () => ({ from: q, rpc: async (fn: string, a: Row) => { await rpc(fn, a); return { error: null }; } }), must: (r: any) => r.data, rpc, readAll: async (make: () => any) => (await make()).data, readIn: async (ids: any[], make: (p: any[]) => any) => (await make(ids)).data });
const { dispatchSend, confirmSend, sendTest, senderChoices, recipientMail, recipientInfo } = require("../src/lib/send-data");

let n = 0;
const make = (ws: string, widget: string | null, status = "draft"): string => {
  const id = `s${++n}`;
  T.sends.push({ id, workspace_id: ws, group_kind: null, widget_id: widget, status, subject: "제목", preheader: "", purpose: "general", blocks: [{ type: "p", runs: [{ text: "본문" }] }], audience: { mode: "manual", emails: [{ email: "a@t.test", name: "a" }] }, links: {}, carried_at: null, deleted_at: null, scheduled_at: "2026-01-01T00:00:00Z" });
  return id;
};
const catcher = () => { const mails: any[] = []; return { mails, deliver: async (m: any) => { mails.push(m); return { id: "m" }; } }; };
const addr = (from: string) => from.slice(from.indexOf("<") + 1, -1);
const tested = async (ws: string, widget: string | null) => { const c = catcher(); await sendTest(ws, make(ws, widget), ["me@t.test"], "ko", c.deliver); return c.mails[0]; };
const sent = async (ws: string, widget: string | null) => { const id = make(ws, widget); await confirmSend(ws, { type: "system" }, id, null, async () => {}); const c = catcher(); await dispatchSend(id, c.deliver, async () => {}); return { id, mail: c.mails[0] }; };
const codeOf = (p: Promise<unknown>) => p.then(() => "ok", (e: any) => e.code ?? e.message);

(async () => {
  const rows = [{ id: "f-w", sites: ["wa"] }, { id: "g-w", sites: ["wb"] }, { id: "x-w", sites: [] }];
  const pickOf = async (widget: string | null) => (await senderChoices("w", rows, widget)).find((c: Row) => c.on);
  const saved = (await senderChoices("w", rows, null))[1].site;
  ok(saved === "wb" && (await pickOf(saved)).row.id === "g-w", "두 번째 사람을 골라 저장하면 다시 열어도 선택돼 있다");
  ok((await pickOf(null)).row.id === "f-w" && (await pickOf("wa")).row.id === "f-w", "고르지 않았거나 첫 사람의 사이트면 첫 사람이다");
  const list = await senderChoices("w", rows, "wb");
  ok(list.length === 2 && list[0].own.from_name === "f-name" && list[1].own.company === "g-co", "연결이 없는 사람은 빼고, 미리보기 값은 각 사람의 것이다");

  const t = await tested("w", "wb");
  ok(addr(t.from) === "g@alpha.test" && t.from.startsWith('"g-name"') && t.replyTo === "re@g.test" && t.html.includes("g-addr") && !/alpha-(co|addr|contact)/.test(t.html), "시험 발송은 고른 사람 값");
  const s = await sent("w", "wb");
  ok(addr(s.mail.from) === "g@alpha.test" && s.mail.replyTo === "re@g.test" && s.mail.html.includes("g-co"), "확정 후 발송은 고른 사람 값");

  // h 는 칸이 비었고 첫 사람 f 는 다른 사이트에 연결돼 있다: 공통 값을 쓰지 않는다
  const own = (await senderChoices("w", [rows[0], { id: "h-w", sites: ["wc"] }], "wc"))[1].own;
  ok(own.from_name === "h-name" && own.company === "워크스페이스" && !own.reply_to && !own.address && !own.contact, "빈 칸에 다른 사이트 값이 섞이지 않는다");
  ok((await codeOf(confirmSend("w", { type: "system" }, make("w", "wc"), null, async () => {}))) === "check", "빈 꼬리말은 남의 값으로 채우지 않고 확정을 막는다");

  for (const widget of [null, "wa"]) {
    const a = await tested("w", widget), b = await sent("w", widget);
    ok(addr(a.from) === "noreply@shared.test" && a.replyTo === "help@alpha.test", `기본값(${widget}) 시험 발송: 첫 사람의 빈 칸은 공통 값이다`);
    ok(addr(b.mail.from) === "f@alpha.test" && b.mail.from.startsWith('"f-name"') && b.mail.replyTo === "help@alpha.test" && b.mail.html.includes("alpha-addr"), `기본값(${widget}) 확정 발송: 이름은 첫 사람, 빈 칸은 공통 값이다`);
  }
  const o = await sent("o", null);
  ok(addr(o.mail.from) === "f@alpha.test" && byId("sends", o.id).widget_id === null, "사이트 하나: 고르지 않은 발송은 첫 사람 그대로다");

  ok((await codeOf(sendTest("u", make("u", "ub"), ["me@t.test"], "ko", catcher().deliver))) === "domain_required", "고른 사람의 도메인 인증이 풀리면 시험 발송 거절");
  ok((await codeOf(confirmSend("u", { type: "system" }, make("u", "ub"), null, async () => {}))) === "domain_required", "확정 거절");
  const p = make("u", "ub", "scheduled"); const c = catcher();
  await dispatchSend(p, c.deliver, async () => {});
  ok(!c.mails.length && byId("sends", p).status === "draft", "예약 발송은 나가지 않고 임시 저장으로 돌아간다");

  // 첫 사람의 도메인만 인증이 풀리면 그 사람 사이트의 발송을 다른 사이트에 연결한 사람의 주소로 보내지 않는다. 사이트를 고르지 않아 그 사이트로 정해져도 같다
  for (const [ws, mine, other] of [["v", "va", "vb"], ["x", "xb", "xa"]]) {
    for (const widget of [mine, null]) {
      const c = catcher(), why = `${ws}/${widget}`;
      ok((await codeOf(confirmSend(ws, { type: "system" }, make(ws, widget), null, async () => {}))) === "domain_required", `${why}: 첫 사람의 인증이 풀리면 확정 거절`);
      ok((await codeOf(sendTest(ws, make(ws, widget), ["me@t.test"], "ko", c.deliver))) === "domain_required", `${why}: 시험 발송 거절`);
      const id = make(ws, widget, "scheduled");
      T.send_recipients.push({ id: `r-${id}`, send_id: id, contact_id: null, email: "a@t.test", name: "a", attempts: 0, status: "queued", subject: null, blocks: null });
      ok((await recipientMail(ws, id)).from === null, `${why}: 내용 보기에 다른 사이트 주소가 없다`);
      await dispatchSend(id, c.deliver, async () => {});
      ok(!c.mails.length && byId("sends", id).status === "draft", `${why}: 예약 발송은 나가지 않고 임시 저장으로 돌아간다`);
    }
    ok(addr((await sent(ws, other)).mail.from) === "g@beta.test", `${ws}/${other}: 둘째 사람의 사이트는 자기 주소로 나간다`);
    byId("send_mail_domains", `d-${ws}`).status = "verified";
    for (const widget of [mine, null]) ok(addr((await sent(ws, widget)).mail.from) === "f@alpha.test", `${ws}/${widget}: 다시 인증되면 첫 사람 주소로 나간다`);
  }

  // 첫 사람의 칸: 고르지 않았을 때(null)와 직접 고른 사이트(ya) 모두 이름, 답장 주소, 꼬리말, 수신 거부 화면이 그 사람 값이다
  const filled = (html: string) => ["f-co", "f-addr", "f-contact"].every((v) => html.includes(v));
  for (const widget of [null, "ya"]) {
    const a = await tested("y", widget), b = await sent("y", widget); // 공통 상호, 주소, 연락처가 비어도 확정된다
    ok(a.from.startsWith('"f-name"') && a.replyTo === "re@f.test" && filled(a.html), `첫 사람(${widget}) 시험 발송은 자기 칸의 값`);
    ok(addr(b.mail.from) === "f@alpha.test" && b.mail.from.startsWith('"f-name"') && b.mail.replyTo === "re@f.test" && filled(b.mail.html), `첫 사람(${widget}) 확정 발송은 자기 칸의 값`);
    const ad = make("y", widget, "scheduled"), c = catcher(), token = `tokenad${widget ?? "null"}0000000000`.slice(0, 20);
    byId("sends", ad).purpose = "ad";
    T.send_recipients.push({ id: token, workspace_id: "y", send_id: ad, contact_id: null, email: "a@t.test", name: "a", attempts: 0, status: "queued", subject: null, blocks: null });
    await dispatchSend(ad, c.deliver, async () => {});
    ok(c.mails[0].from.startsWith('"f-name"') && c.mails[0].replyTo === "re@f.test" && filled(c.mails[0].html), `첫 사람(${widget}) 광고 메일은 자기 칸의 값`);
    const u = await recipientInfo(token);
    ok(u.workspace === "f-name" && u.sender.company === "f-co" && u.sender.reply_to === "re@f.test", `첫 사람(${widget}) 수신 거부 화면은 자기 칸의 값`);
    const own = (await senderChoices("y", [{ id: "f-y", sites: ["ya"] }], widget))[0].own;
    ok(own.from_name === "f-name" && own.reply_to === "re@f.test" && own.company === "f-co" && own.address === "f-addr" && own.contact === "f-contact", `첫 사람(${widget}) 작성 화면 미리보기 값은 발송 값과 같다`);
  }
  const z = (await sent("z", null)).mail;
  ok(z.html.includes("f-co") && !/alpha-co(?!ntact)/.test(z.html) && z.html.includes("alpha-addr") && z.html.includes("alpha-contact") && z.replyTo === "help@alpha.test", "첫 사람이 채운 칸만 덮고 비운 칸은 공통 값이다");
  ok((await senderChoices("z", [{ id: "legacy", sites: [] }], null))[0].own === null, "보내는 사람 행이 없는 옛 항목은 own 이 없어 정보 창이 열린다");
  process.exit(0);
})();
