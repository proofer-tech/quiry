// 약관 메일(변경 고지, 처리 결과, 재확인)에 다른 사이트에 연결한 보내는 사람의 값이 섞이지 않는지 본다(db 를 메모리 가짜로, SES 는 주입한 가짜).
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-send-foreign-sender.cts
process.env.PUBLIC_BASE_URL ??= "https://quiry.me";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
type Row = Record<string, any>;
const COMMON = { from_name: "알파이름", reply_to: "reply@alpha.test", company: "알파회사", address: "알파주소", contact: "알파연락처", unsub_text: "알파안내" };
const WS = (id: string, extra: Row = {}): Row => ({ id, slug: id, name: "워크스페이스", plan: "free", plan_override: null, hide_brand: false, send_paused: false, locked_at: null, ses_tenant_name: null, send_domain_id: null, send_from_local: null,
  settings: null, send_sender: COMMON, mail_reply_to: "ws@reply.test", workspace_app_packs: [], theme: null, ...extra });
const F = (ws: string, extra: Row = {}): Row => ({ id: `f-${ws}`, workspace_id: ws, name: "알파사람", local_part: "alpha", domain_id: `d-${ws}`, reply_to: "me@alpha.test", company: "알파법인", address: "알파빌딩", contact: "알파전화", ...extra });
const site = (ws: string, id: string, name: string) => ({ id, workspace_id: ws, name, display_name: `${name}몰` });
const dom = (ws: string, status = "verified", id = `d-${ws}`, domain = "alpha.test") => ({ id, workspace_id: ws, domain, status });
const T: Record<string, Row[]> = {
  // w: 사이트 A, B 와 A 에 연결한 보내는 사람 1명. e: 같은데 연결한 사람의 네 칸이 비었다. n: 연결 없음. o: 사이트 하나. t: 임시 워크스페이스
  workspaces: [WS("w"), WS("e"), WS("n"), WS("o"), WS("t", { slug: "tmp-1" })],
  widgets: [site("w", "wa", "가"), site("w", "wb", "나"), site("e", "ea", "가"), site("e", "eb", "나"), site("n", "na", "가"), site("n", "nb", "나"), site("o", "oa", "가"), site("t", "ta", "가"), site("t", "tb", "나")],
  send_mail_domains: ["w", "e", "n", "o", "t"].map((w) => dom(w)),
  send_senders: [F("w"), F("e", { reply_to: null, company: null, address: null, contact: null }), F("n"), F("o"), F("t")],
  send_sender_sites: ["w", "e", "o", "t"].map((w) => ({ workspace_id: w, sender_id: `f-${w}`, widget_id: `${w}a` })),
  claimables: [{ workspace_id: "t", expires_at: "2999-01-01T00:00:00Z", claimed_at: null, retired_at: null }],
  sends: [], send_recipients: [], send_suspensions: [], contacts: [], contact_identities: [], consent_items: [], plan_table: [],
};
function q(table: string) {
  const f: ((r: Row) => boolean)[] = [];
  let lim = Infinity, upd: Row | null = null;
  const run = () => (T[table] ?? []).filter((x) => f.every((g) => g(x))).slice(0, lim);
  const b: any = {
    select: () => b, order: () => b, limit: (n: number) => { lim = n; return b; }, or: () => b, not: () => b,
    eq: (k: string, v: any) => { f.push((r) => r[k] === v); return b; }, in: (k: string, v: any[]) => { f.push((r) => v.includes(r[k])); return b; },
    is: (k: string, v: any) => { f.push((r) => (r[k] ?? null) === v); return b; }, update: (p: Row) => { upd = p; return b; },
    single: () => Promise.resolve({ data: run()[0], error: null }), maybeSingle: () => Promise.resolve({ data: run()[0] ?? null, error: null }),
    then: (a: any, c: any) => { if (upd) run().forEach((r) => Object.assign(r, upd)); return Promise.resolve({ data: run(), count: run().length, error: null }).then(a, c); },
  };
  return b;
}
const rpc = async (fn: string, a: Row) => {
  if (fn === "cmd_send_begin" || fn === "cmd_send_claim") return true;
  if (fn === "cmd_send_mark") T.send_recipients.find((x) => x.id === a.p_recipient)!.status = a.p_status;
  return 0;
};
const stub = (path: string, exports: Row) => { const p = require.resolve(path); require.cache[p] = { id: p, filename: p, loaded: true, exports } as never; };
require("../src/lib/db");
stub("../src/lib/db", { db: () => ({ from: q }), must: (r: any) => r.data, rpc, readIn: async (ids: any[], make: (p: any[]) => any) => (await make(ids)).data });
// get_term_notice 가 읽는 termFromSites 의 사이트 목록과 권한만 가짜
const sitesOfWs = (ws: string) => T.widgets.filter((x) => x.workspace_id === ws).map((x) => ({ id: x.id, key: x.id, name: x.display_name }));
stub("../src/lib/consent-items", { termSites: async (ws: string) => sitesOfWs(ws), getItem: async () => null });
stub("../src/lib/site-scope", { accountSiteIds: async (ctx: Row) => sitesOfWs(ctx.workspace.id).map((s) => s.id), canSite: async () => true });
const { dispatchSend, recipientInfo, noticeFromSite, loadSendWs, wsOfSend, groupFrom, fromAddr, termTenant } = require("../src/lib/send-data");
const { previewNotice } = require("../src/lib/term-notify");
const { termFromSites } = require("../src/lib/term-save");
termTenant.ensure = async (ws: string) => `ws-${ws}`;

const KINDS = ["change", "result", "reconfirm"];
const TERM = "noreply@term.quiry.me";
let n = 0;
const send = async (ws: string, kind: string, widget: string | null): Promise<Row | undefined> => {
  const id = `s${++n}`;
  T.sends.push({ id, workspace_id: ws, group_kind: kind, widget_id: widget, status: "sending", subject: "제목", preheader: "", purpose: null, blocks: [{ type: "p", runs: [{ text: "본문" }] }], links: {}, carried_at: null, deleted_at: null });
  T.send_recipients.push({ id: `r${n}`, send_id: id, contact_id: null, email: "a@t.test", name: "a", attempts: 0, status: "queued", subject: null, blocks: null });
  let mail: Row | undefined;
  await dispatchSend(id, async (m: any) => { mail = m; return { id: "m" }; }, async () => {});
  return mail;
};
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const head = (name: string, addr: string) => `=?UTF-8?B?${b64(name)}?= <${addr}>`;
const blob = (m: Row) => [m.from.replace(/=\?UTF-8\?B\?([^?]+)\?=/g, (_: string, x: string) => Buffer.from(x, "base64").toString()), m.replyTo, m.html, m.text].join("\n");
const load = async () => ({ textId: "t", itemId: "i", itemName: "이용약관", templateKey: null, effectiveOn: "2027-03-01", version: "v1", prevVersion: null, message: null, notifyAt: null, unfavorable: false, slug: "w", wsName: "워크스페이스" });
const preview = (ws: string, widget: string) => previewNotice(ws, "t", {}, { load, io: { consenters: async () => [], from: () => noticeFromSite(ws, widget) } });
const addrOf = (v?: string | null) => v?.match(/<(.*)>/)?.[1] ?? null;
// 미리보기(콘솔, MCP preview_consent_notice), get_term_notice, 실제 발송 ws 의 값이 같은가
const same = async (ws: string, widget: string) => {
  const pv = await preview(ws, widget);
  const row = (await termFromSites({ workspace: { id: ws } }, null)).find((s: Row) => s.id === widget);
  const sw = await wsOfSend({ workspace_id: ws, group_kind: "change", widget_id: widget });
  const addr = sw.send_domain ? fromAddr(sw) : null;
  ok(pv.from.address === addr && row.address === addr && addrOf(pv.mail.from) === addr, `${ws}/${widget}: 미리보기, get_term_notice, 발송 ws 의 address 가 같다(${addr})`);
  ok(pv.from.replyTo === (sw.sender.reply_to ?? null) && pv.mail.replyTo === (sw.sender.reply_to ?? null), `${ws}/${widget}: 답장 주소가 같다`);
  for (const kind of ["result", "reconfirm"]) ok((await groupFrom(ws, widget, kind)).address === addr, `${ws}/${widget}: ${kind} 미리보기 address 가 같다`);
  return row;
};
const ALPHA = /알파|alpha/;

(async () => {
  for (const ws of ["w", "e"]) {
    for (const kind of KINDS) {
      const m = (await send(ws, kind, `${ws}b`))!;
      ok(m.from === head("나몰", TERM) && m.replyTo === "ws@reply.test" && !ALPHA.test(blob(m)) && blob(m).includes("워크스페이스"), `${ws}: B 의 ${kind} 에 A 의 값이 없다`);
    }
    const pv = await preview(ws, `${ws}b`);
    ok(!ALPHA.test(blob(pv.mail)), `${ws}: B 의 변경 고지 미리보기에도 A 의 값이 없다`);
    const row = await same(ws, `${ws}b`);
    ok(row.ownAddress === null, `${ws}: B 의 site_domain_address 는 null`);
    ok(row.noSender === true, `${ws}: B 는 보내는 사람 없이 term 주소(설정 화면의 안내 대상)`);
    ok((await same(ws, `${ws}a`)).noSender === false, `${ws}: 연결한 A 에는 안내가 없다`);
    const names = (await noticeFromSite(ws, `${ws}b`)).names;
    ok(names.site === "나몰" && names.company === "워크스페이스", `${ws}: B 의 names 는 사이트 표시 이름과 워크스페이스 이름`);
  }
  // A 의 세 메일은 고치기 전과 같다(아래 값은 고치기 전 코드의 출력이다)
  for (const kind of KINDS) {
    const m = (await send("w", kind, "wa"))!, e = (await send("e", kind, "ea"))!;
    ok(m.from === head("알파사람", "alpha@alpha.test") && m.replyTo === "me@alpha.test" && m.text.includes("알파법인 · 알파빌딩 · 알파전화") && m.text.includes("알파안내"), `w: A 의 ${kind} 는 그대로`);
    ok(e.from === head("알파사람", "alpha@alpha.test") && e.replyTo === "reply@alpha.test" && e.text.includes("알파회사 · 알파주소 · 알파연락처") && e.text.includes("알파안내"), `e: 네 칸이 빈 A 의 ${kind} 도 그대로`);
  }
  // 연결 없는 워크스페이스, 사이트 하나, 사이트 null 은 그대로
  for (const [ws, widget] of [["n", "nb"], ["o", "oa"], ["w", null]] as const) {
    ok(!widget || !(await noticeFromSite(ws, widget)).foreign, `${ws}/${widget}: 남의 값이 아니다`);
    for (const kind of KINDS) {
      const m = (await send(ws, kind, widget))!;
      const linked = widget === "oa";
      ok(m.from === head(linked ? "알파사람" : "알파이름", "alpha@alpha.test") && m.replyTo === (linked ? "me@alpha.test" : "reply@alpha.test"), `${ws}/${widget}: ${kind} 는 그대로`);
    }
  }
  // 맨 위 그림: 보내는 사람을 연결하지 않았고 남의 값도 아닌 사이트(n/nb)의 처리 결과, 재확인은 변경 고지와 같은 그림을 쓴다
  const LOGO = "https://cdn.test/logo.png";
  const nb = T.widgets.find((x) => x.id === "nb")!, nws = T.workspaces.find((x) => x.id === "n")!;
  const wsAll = async () => Promise.all(KINDS.map((kind) => wsOfSend({ workspace_id: "n", group_kind: kind, widget_id: "nb" })));
  // From, 답장 주소, 꼬리말은 그림이 없을 때(위에서 확인한 값)와 같아야 한다
  const sendAll = async () => { const out: Row[] = []; for (const kind of KINDS) out.push((await send("n", kind, "nb"))!); return out; };
  const plain = await sendAll();
  const cut = (t: string) => t.replace(/\/u\/r\d+/g, ""); // 수신 거부 주소의 받는 사람 id 는 발송마다 다르다
  ok(plain.every((m) => !m.html.includes("<img")), "n/nb: 아이콘과 로고가 없으면 <img 가 없다");
  nws.theme = { logo: { light: "https://cdn.test/logo.svg" } };
  ok((await sendAll()).every((m) => !m.html.includes("<img")), "n/nb: SVG 로고만 있으면 <img 가 없다");
  for (const [label, icon, want] of [["워크스페이스 로고", null, LOGO], ["사이트 아이콘", "https://cdn.test/icon.png", "https://quiry.me/api/favicon/nb?s=96"]] as const) {
    nws.theme = { logo: { light: LOGO } }; nb.favicon_url = icon;
    const [change, ...rest] = await wsAll();
    ok(change.logo === want && rest.every((w) => w.logo === want), `n/nb: ${label}는 처리 결과, 재확인도 변경 고지와 같다(${want})`);
    const base = await loadSendWs("n");
    ok(rest.every((w) => w.send_domain === base.send_domain && w.send_from_local === base.send_from_local && w.sender === base.sender), `n/nb: ${label}가 있어도 주소와 보내는 사람 값은 워크스페이스 그대로`);
    const ms = await sendAll();
    ok(ms.every((m, i) => m.html.includes(`<img src="${want}"`) && m.from === plain[i].from && m.replyTo === plain[i].replyTo && cut(m.text) === cut(plain[i].text)), `n/nb: ${label} 메일의 From, 보내는 이름, 답장 주소, 꼬리말은 그대로`);
  }
  for (const [widget, purpose] of [["nb", null], ["nb", "ad"]] as const) ok((await wsOfSend({ workspace_id: "n", group_kind: null, widget_id: widget, purpose })).logo === undefined, `n/nb: ${purpose ?? "일반"} 발송의 ws 에는 그림이 없다`);
  nws.theme = null; nb.favicon_url = null;

  // 임시 워크스페이스는 term 주소를 쓸 수 없고 다른 주소로 폴백하지 않는다
  const tf = await noticeFromSite("t", "tb");
  const tw = await wsOfSend({ workspace_id: "t", group_kind: "result", widget_id: "tb" });
  ok(tf.address === null && tf.ownAddress === null && !tw.send_domain, "임시 워크스페이스의 B 는 보낼 주소가 없다");
  for (const kind of KINDS) ok((await send("t", kind, "tb")) === undefined, `t: B 의 ${kind} 는 나가지 않는다`);

  // B 에 두 번째 사람을 연결하고 칸을 비운 경우. F 의 도메인 인증이 풀려 두 번째 사람이 첫 인증 도메인 사람이어도 F 의 칸은 나오지 않는다
  T.send_mail_domains.push(dom("w", "verified", "d2", "beta.test"));
  T.send_senders.push({ id: "s2", workspace_id: "w", name: "베타", local_part: "care", domain_id: "d2", reply_to: null, company: null, address: null, contact: null });
  T.send_sender_sites.push({ workspace_id: "w", sender_id: "s2", widget_id: "wb" });
  for (const verified of [true, false]) {
    T.send_mail_domains[0].status = verified ? "verified" : "pending";
    for (const kind of KINDS) {
      const m = (await send("w", kind, "wb"))!;
      ok(m.from === head("베타", "care@beta.test") && m.replyTo === "ws@reply.test" && !ALPHA.test(blob(m)), `w: 두 번째 사람의 ${kind}(F 인증 ${verified})에 F 의 값이 없다`);
    }
    await same("w", "wb");
  }
  // F 의 도메인 인증만 풀리면 F 사이트의 메일은 term 주소로 나가고 두 번째 사람의 주소가 나오지 않는다. 연결을 서로 바꿔도 같다
  const links = T.send_sender_sites.filter((l) => l.workspace_id === "w");
  for (const [mine, other] of [["wa", "wb"], ["wb", "wa"]]) {
    links.find((l) => l.sender_id === "f-w")!.widget_id = mine;
    links.find((l) => l.sender_id === "s2")!.widget_id = other;
    for (const kind of KINDS) {
      const m = (await send("w", kind, mine))!;
      ok(m.from === head("알파사람", TERM) && m.replyTo === "me@alpha.test" && m.text.includes("알파법인 · 알파빌딩 · 알파전화") && !/beta|베타/.test(blob(m)), `w/${mine}: 인증이 풀린 F 사이트의 ${kind} 에 두 번째 사람의 값이 없다`);
    }
    const row = await same("w", mine);
    ok(row.address === TERM && row.ownAddress === null && row.noSender === false, `w/${mine}: get_term_notice 의 두 주소에도 없다`);
  }
  links.find((l) => l.sender_id === "f-w")!.widget_id = "wa";
  links.find((l) => l.sender_id === "s2")!.widget_id = "wb";
  // 임시 워크스페이스는 term 주소를 쓸 수 없으니 보낼 주소가 없다
  T.send_mail_domains.find((d) => d.id === "d-t")!.status = "pending";
  T.send_mail_domains.push(dom("t", "verified", "d2-t", "beta.test"));
  T.send_senders.push({ id: "s2-t", workspace_id: "t", name: "베타", local_part: "care", domain_id: "d2-t" });
  T.send_sender_sites.push({ workspace_id: "t", sender_id: "s2-t", widget_id: "tb" });
  for (const kind of KINDS) ok(!(await wsOfSend({ workspace_id: "t", group_kind: kind, widget_id: "ta" })).send_domain && (await send("t", kind, "ta")) === undefined, `t: 인증이 풀린 F 사이트의 ${kind} 는 나가지 않는다`);

  // 두 번째 사람의 도메인 인증이 풀리면 term 주소로 나가고 F 의 주소로 폴백하지 않는다
  T.send_mail_domains[0].status = "verified";
  T.send_mail_domains.find((d) => d.id === "d2")!.status = "pending";
  const m = (await send("w", "change", "wb"))!;
  ok(m.from === head("베타", TERM) && !ALPHA.test(blob(m)), "풀린 두 번째 사람은 term 주소로 나가고 F 의 값이 없다");
  ok(!!(await loadSendWs("w")).send_domain, "일반 발송의 바탕 값은 그대로");

  // 메일의 수신 거부 링크가 여는 화면(recipientInfo). 토큰 형식에 맞게 받는 사람 id 를 바꾼다
  T.send_sender_sites = T.send_sender_sites.filter((l) => l.sender_id !== "s2");
  const page = async (ws: string, kind: string, widget: string | null) => {
    await send(ws, kind, widget);
    const rec = T.send_recipients[T.send_recipients.length - 1];
    rec.id = `tok${String(n).padStart(16, "0")}`; rec.workspace_id = ws;
    T.sends[T.sends.length - 1].group_kind = kind || null;
    return recipientInfo(rec.id);
  };
  for (const ws of ["w", "e"]) for (const kind of KINDS) {
    const b = await page(ws, kind, `${ws}b`);
    ok(b.workspace === "나몰" && b.sender.company === "워크스페이스" && !ALPHA.test(JSON.stringify([b.workspace, b.sender])), `${ws}: B 의 ${kind} 수신 거부 화면에 A 의 이름과 꼬리말이 없다`);
  }
  // A 의 일반 발송 화면은 첫 보내는 사람 A 의 칸이다
  const g = await page("w", "", "wa");
  ok(g.workspace === "알파사람" && g.sender.company === "알파법인" && g.sender.reply_to === "me@alpha.test", "w/wa: 일반 발송 수신 거부 화면은 첫 사람의 값");
  // A 의 약관 메일과, 거절 대상인 사이트 B 의 일반 발송 화면은 워크스페이스 공통 값 그대로다
  for (const [kind, widget] of [...KINDS.map((k) => [k, "wa"]), ["", "wb"]]) {
    const a = await page("w", kind, widget);
    ok(a.workspace === "알파이름" && a.sender === COMMON, `w/${widget}: ${kind || "일반 발송"} 수신 거부 화면은 그대로`);
  }
})().catch((e) => { console.error(e); process.exit(1); });
