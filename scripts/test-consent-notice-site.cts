// 처리 결과 통지와 2년 재확인이 항목이 속한 사이트의 이름과 보내는 사람으로 나가는지(db 를 메모리 가짜로, SES 는 주입한 가짜).
// 실행: SUPABASE_SECRET_KEY=x npx -y tsx scripts/test-consent-notice-site.cts
// 화면까지 그리므로 react-server 조건 없이 돌린다: server-only 는 빈 모듈로 바꾼다
const stub = (path: string, over: Row) => { const p = require.resolve(path); require.cache[p] = { id: p, filename: p, loaded: true, exports: over } as never; };
stub("server-only", {});
require.extensions[".css"] = () => {};
stub("next/navigation", { notFound: () => { throw new Error("notFound"); }, redirect: (u: string) => { throw new Error(u); }, useRouter: () => ({}) });
process.env.PUBLIC_BASE_URL ??= "https://quiry.me";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
type Row = Record<string, any>;
const NOW = new Date("2026-12-25T12:00:00+09:00");
const WS = (id: string, name: string) => ({ id, slug: id, name, mail_reply_to: "reply@ws.test", plan: "partner", plan_override: null, hide_brand: false, send_paused: false, locked_at: null, ses_tenant_name: null, send_domain_id: "dw", send_from_local: null,
  settings: { services: { send: true, term: true }, term: { auto_notice: { on: true, by: "t", at: "2026-12-01T00:00:00Z" }, result_when: "now", reconfirm: { on: true } } },
  send_sender: { company: "with CTO 주식회사", reply_to: "contact@withcto.com", from_name: "with CTO", address: "https://withcto.com", contact: "contact@withcto.com" }, workspace_app_packs: [] });
const T: Record<string, Row[]> = {
  workspaces: [WS("w", "with CTO"), { ...WS("x", "다른 워크스페이스"), send_domain_id: "dx", send_sender: { company: "타사", reply_to: "a@other.com", from_name: "타사" } }],
  send_mail_domains: [{ id: "dw", workspace_id: "w", domain: "withcto.com", status: "verified" }, { id: "dq", workspace_id: "w", domain: "send.quiry.me", status: "verified" }, { id: "dx", workspace_id: "x", domain: "other.com", status: "verified" }],
  send_senders: [{ id: "s1", workspace_id: "w", name: "quiry", local_part: "noreply", domain_id: "dq", reply_to: "help@quiry.me", company: "프루퍼 주식회사", address: "서울시 quiry", contact: "hello@quiry.me" }],
  send_sender_sites: [{ workspace_id: "w", sender_id: "s1", widget_id: "g1" }, { workspace_id: "w", sender_id: "s1", widget_id: "g3" }],
  widgets: [{ id: "g1", workspace_id: "w", name: "quiry", display_name: "quiry" }, { id: "g2", workspace_id: "w", name: "blog", display_name: "블로그" }, { id: "g3", workspace_id: "w", name: "docs", display_name: "독스" }, { id: "gx", workspace_id: "x", name: "shop", display_name: "상점" }],
  consent_items: [{ id: "i1", workspace_id: "w", widget_id: "g1", template_key: "marketing_email", created_at: "1" }, { id: "i2", workspace_id: "w", widget_id: "g2", template_key: "marketing_email", created_at: "2" }, { id: "i3", workspace_id: "w", widget_id: "g3", template_key: "marketing_email", created_at: "3" }, { id: "ix", workspace_id: "x", widget_id: "gx", template_key: "marketing_email", created_at: "4" }],
  consent_events: [], consent_notices: [], consents: [], contacts: [], contact_identities: [],
  send_templates: [{ id: "t1", workspace_id: null, system: true, system_key: "consent_result", channel: "mail", created_at: "1", subject: "{사이트} 처리 결과", blocks: [{ type: "p", runs: [{ text: "{사이트} 수신 {처리 결과}" }] }] }, { id: "t2", workspace_id: null, system: true, system_key: "consent_reconfirm", channel: "mail", created_at: "1", subject: "{사이트} 재확인", blocks: [{ type: "p", runs: [{ text: "{사이트} 에서 {동의일} 동의" }] }] }],
  sends: [], send_recipients: [], send_suspensions: [], plan_table: [],
};
const groupAdds: Row[] = [];
function q(table: string) {
  const f: ((r: Row) => boolean)[] = [];
  let head = false, ord: string | null = null, lim = Infinity, upd: Row | null = null;
  const run = () => { let r = (T[table] ?? []).filter((x) => f.every((g) => g(x))); if (ord) r = [...r].sort((a, b) => String(a[ord!]).localeCompare(String(b[ord!]))); return r.slice(0, lim); };
  const b: any = {
    select: (_c?: string, o?: any) => { head = !!o?.head; return b; }, order: (c: string) => { ord = c; return b; }, limit: (n: number) => { lim = Number.isFinite(n) ? n : Infinity; return b; },
    eq: (k: string, v: any) => { f.push((r) => r[k] === v); return b; }, in: (k: string, v: any[]) => { f.push((r) => v.map(String).includes(String(r[k]))); return b; },
    gte: (k: string, v: any) => { f.push((r) => String(r[k]) >= String(v)); return b; }, is: (k: string, v: any) => { f.push((r) => (r[k] ?? null) === v); return b; },
    not: (k: string, _o: string, v: any) => { f.push((r) => (k.includes("->") ? true : (r[k] ?? null) !== v)); return b; },
    or: () => b, update: (p: Row) => { upd = p; return b; },
    single: () => Promise.resolve({ data: run()[0], error: null }), maybeSingle: () => Promise.resolve({ data: run()[0] ?? null, error: null }),
    then: (a: any, c: any) => { if (upd) run().forEach((r) => Object.assign(r, upd)); return Promise.resolve({ data: head ? null : run(), count: run().length, error: null }).then(a, c); },
  };
  return b;
}
const rpcs: { fn: string; args: Row }[] = [];
const sentMails: Row[] = [];
const rpc = async (fn: string, a: Row) => {
  rpcs.push({ fn, args: a });
  if (fn === "cmd_send_group_add") {
    let s = T.sends.find((x) => x.group_kind === a.p_kind && x.group_key === a.p_key && x.workspace_id === a.p_ws);
    if (!s) { s = { id: `send${T.sends.length}`, workspace_id: a.p_ws, group_kind: a.p_kind, group_key: a.p_key, subject: a.p_subject, status: "queued", widget_id: null, links: {}, blocks: [], purpose: null, preheader: "", carried_at: null }; T.sends.push(s); }
    for (const i of a.p_items) T.send_recipients.push({ ...i, send_id: s.id, status: "queued", attempts: 0 });
    groupAdds.push({ key: a.p_key, ws: a.p_ws, send: s.id });
    return { send_id: s.id, created: true, added: a.p_items.length };
  }
  if (fn === "cmd_consent_notice_many") { T.consent_notices.push(...a.p_rows.map((r: Row) => ({ ...r, workspace_id: a.p_ws }))); return a.p_rows.length; }
  if (fn === "cmd_send_begin" || fn === "cmd_send_claim") return true;
  if (fn === "credit_short" || fn === "consume_credit") return 0;
  if (fn === "cmd_send_mark") { const r = T.send_recipients.find((x) => x.id === a.p_recipient); if (r) r.status = a.p_status; return null; }
  return null;
};
const sendRec = q("send_recipients");
const origFrom = q;
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
require.cache[dbPath]!.exports = { db: () => ({ from: (t: string) => { const b = origFrom(t); if (t === "send_recipients") { const sel = b.select; b.select = (c: string, o: any) => { sel(c, o); return b; }; } return b; }, rpc: async (fn: string, a: Row) => ({ data: await rpc(fn, a), error: null }) }), must: (r: any) => r.data, rpc, readIn: async (ids: any[], make: (p: any[]) => any) => (await make(ids)).data, readAll: async (make: () => any) => (await make()).data };
const { runResultNotices, noticeWorkspace } = require("../src/lib/consent-result-job");
const { reconfirmDaily } = require("../src/lib/consent-reconfirm-job");
const { dispatchSend, termTenant } = require("../src/lib/send-data");
// 항목 화면: 로그인과 항목 조회만 가짜로 바꾸고 안내 메일 탭은 실제 코드로 그린다
stub("../src/lib/console-auth", { currentUser: async () => ({ id: "u" }), requirePermission: async () => {} });
stub("../src/app/term/title", { termCtx: async (id: string) => ({ locale: "ko", can: () => true, workspace: T.workspaces.find((w) => w.id === id) }) });
stub("../src/lib/consent-items", { listItems: async () => [], getDraft: async () => null, termSites: async () => [], getItem: async (_w: string, id: string) => ({ item: { ...T.consent_items.find((i) => i.id === id), name: "이메일 광고성 정보 수신" }, versions: [] }) });
const { renderToStaticMarkup } = require("react-dom/server");
const ItemPage = require("../src/app/term/[ws]/i/[id]/page").default;

(async () => {
  // 사이트 g1(연결), g2(연결 없음), g3(연결)의 동의자와 다른 워크스페이스의 동의자
  let ev = 0;
  const grant = (ws: string, item: string, cid: string, atIso: string) => {
    T.contacts.push({ id: cid, workspace_id: ws, name: cid, merged_into: null, send_mail_off_at: null });
    T.contact_identities.push({ workspace_id: ws, contact_id: cid, kind: "email", value: `${cid}@t.test`, verified_at: null, bounced_at: null });
    T.consent_events.push({ id: ++ev, workspace_id: ws, item_id: item, contact_id: cid, kind: "granted", occurred_at: atIso, history_only: false }); // DB 의 기본값
    T.consents.push({ workspace_id: ws, contact_id: cid, item_id: item, status: "granted", event_id: ev });
  };
  const recent = "2026-12-25T10:00:00+09:00", old = "2024-12-30T12:00:00+09:00";
  grant("w", "i1", "a1", recent); grant("w", "i2", "b1", recent); grant("w", "i3", "c1", recent); grant("x", "ix", "x1", recent);
  grant("w", "i1", "a2", old); grant("w", "i3", "c2", old); grant("w", "i2", "b2", old); grant("x", "ix", "x2", old);
  process.env.SUPABASE_SECRET_KEY = "k";
  await runResultNotices(NOW);
  await reconfirmDaily(NOW);
  const rs = T.sends.filter((x) => x.group_kind === "result"), cs = T.sends.filter((x) => x.group_kind === "reconfirm");
  const wid = (arr: Row[], ws: string) => arr.filter((x) => x.workspace_id === ws).map((x) => x.widget_id ?? "").sort().join(",");
  ok(wid(rs, "w") === "g1,g2,g3" && wid(cs, "w") === "g1,g2,g3", "같은 주기(결과)와 같은 달(재확인)에 걸린 세 사이트(연결 없는 사이트 포함)는 그룹 발송이 사이트별이고 각각 widget_id 를 가진다");
  ok(new Set(T.sends.map((x) => `${x.workspace_id}/${x.group_kind}/${x.group_key}`)).size === T.sends.length && T.sends.every((x) => x.group_key.length <= 80), "그룹 키가 겹치지 않고 80자 안이다");
  // 항목 화면(page.tsx)을 그대로 그려, 미리보기의 제목과 보내는 쪽 줄이 실제로 쌓인 메일과 같은지 본다
  const plain = (h: string) => h.replace(/<[^>]*>/g, "").trim();
  for (const [ws, item, widget, site, company] of [["w", "i1", "g1", "quiry", "프루퍼 주식회사"], ["w", "i3", "g3", "독스", "프루퍼 주식회사"], ["w", "i2", "g2", "블로그", "with CTO"], ["x", "ix", "gx", "다른 워크스페이스", "타사"]])
    for (const [kind, tab] of [["result", "result"], ["reconfirm", "re"]]) {
      const rec = T.send_recipients.find((r) => r.send_id === T.sends.find((x) => x.workspace_id === ws && x.group_kind === kind && x.widget_id === widget)!.id)!;
      const html: string = renderToStaticMarkup(await ItemPage({ params: Promise.resolve({ ws, id: item }), searchParams: Promise.resolve({ tab }) }));
      const subject = plain(html.match(/class="td-nh"><b>(.*?)<\/b>/)![1]);
      ok(subject === rec.subject && subject.startsWith(`[${site}] `), `${ws}/${widget}: ${kind} 미리보기 제목이 발송과 같다(${subject})`);
      if (kind !== "result") continue;
      const sender = plain(html.match(/class="td-math">.*?<span>보내는 쪽<\/span><span>(.*?)<\/span>/)![1]);
      ok(sender === rec.blocks[1].runs[1].text && sender === `${site} (${company})`, `${ws}/${widget}: 미리보기 보내는 쪽 줄이 발송과 같다(${sender})`);
    }
  termTenant.ensure = async () => "ws-w";
  const mails: Row[] = []; process.on("unhandledRejection", console.error);
  for (const x of T.sends) (await dispatchSend(x.id, async (m: any) => { mails.push({ ...m, ws: x.workspace_id, kind: x.group_kind, widget: x.widget_id }); return { id: "m" + mails.length }; }, async () => {}));
  const of = (kind: string, widget: string | null, ws = "w") => mails.filter((m) => m.kind === kind && m.widget === widget && m.ws === ws);
  const blob = (m: Row) => [m.subject, m.from, m.replyTo, m.html, m.text].join("\n");
  // 보내는 사람을 연결하지 않은 사이트에도 term 주소 설정이 적용된다
  T.workspaces[0].settings.term.term_from = { g2: true };
  for (const r of T.send_recipients) r.status = "queued";
  const again: Row[] = [];
  for (const x of T.sends.filter((s) => s.workspace_id === "w" && s.widget_id === "g2")) await dispatchSend(x.id, async (m: any) => { again.push(m); return { id: "z" }; }, async () => {});
  ok(again.length === 2 && again.every((m) => m.from.includes("noreply@term.quiry.me") && m.tenant === "ws-w" && m.replyTo === "reply@ws.test"), "연결 없는 사이트의 result, reconfirm 도 고른 term 주소로 나간다");
  for (const kind of ["result", "reconfirm"]) {
    const ms = [...of(kind, "g1"), ...of(kind, "g3")];
    ok(ms.length === 2, `${kind}: 연결한 두 사이트의 메일이 하나씩 나간다`);
    for (const m of ms) {
      ok(!/with CTO|contact@withcto\.com|withcto\.com/.test(blob(m)), `${kind}: 연결 사이트 메일에 워크스페이스 공통 값(with CTO, contact@withcto.com, https://withcto.com)이 0번 나온다`);
      ok(/^quiry <noreply@send\.quiry\.me>$|noreply@send\.quiry\.me/.test(m.from) && /quiry|독스/.test(m.subject), `${kind}: From 은 연결한 보내는 사람, 제목은 사이트 이름이다`);
    }
    ok(/프루퍼|quiry/.test(blob(of(kind, "g1")[0])), `${kind}: 본문에 사이트 이름 quiry 가 채워진다`);
    const u = of(kind, "g2")[0];
    ok(u.replyTo === "reply@ws.test" && u.subject.includes("[블로그]") && (u.html + u.text).includes("with CTO") && !/주식회사|withcto\.com"|contact@withcto|help@quiry|서울시/.test(blob(u)), `${kind}: 연결 없는 사이트는 첫 보내는 사람의 값 없이 사이트 이름, 워크스페이스 답장 주소와 이름으로 나간다`);
    const o = of(kind, "gx", "x")[0];
    ok(o.from.includes("other.com") && o.subject.includes("다른 워크스페이스") && !/withcto/.test(blob(o)), `${kind}: 다른 워크스페이스는 자기 값 그대로 나간다`);
  }
})().catch((e) => { console.error(e); process.exit(1); });
