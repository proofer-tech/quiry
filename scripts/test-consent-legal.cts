// 약관과 동의 통지의 법적 요건(f16bca3c): 메일을 끈 고객에게도 가는 법정 안내, 개인정보 동의의 간주 문구, 처리 결과 본문, 발송 정지 알림.
// db 를 메모리 가짜로, 발송은 주입한 가짜다. 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-consent-legal.cts
process.env.PUBLIC_BASE_URL ??= "https://quiry.me";
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
type Row = Record<string, any>;
const T: Record<string, Row[]> = {
  workspaces: [{ id: "w", slug: "w", name: "워크스페이스", plan: "partner", hide_brand: false, send_paused: false, locked_at: null, settings: null, send_sender: {}, workspace_app_packs: [] }],
  widgets: [{ id: "wa", workspace_id: "w", name: "가", display_name: "가몰" }],
  send_mail_domains: [{ id: "d", workspace_id: "w", domain: "a.test", status: "verified" }],
  send_senders: [{ id: "f", workspace_id: "w", name: "가", local_part: "hi", domain_id: "d" }],
  send_sender_sites: [{ workspace_id: "w", sender_id: "f", widget_id: "wa" }],
  sends: [], send_recipients: [], send_suspensions: [], claimables: [], plan_table: [],
  contacts: [{ id: "c1", workspace_id: "w", name: "끈 고객", send_mail_off_at: "2026-12-01T00:00:00Z", merged_into: null }],
  contact_identities: [{ workspace_id: "w", contact_id: "c1", kind: "email", value: "off@x.test", bounced_at: null, verified_at: null }],
  consent_items: [{ id: "privacy", workspace_id: "w", template_key: "privacy" }, { id: "terms", workspace_id: "w", template_key: null }, { id: "ad", workspace_id: "w", template_key: "marketing_email" }],
  consent_texts: [{ id: "11111111-1111-1111-1111-111111111111", workspace_id: "w", item_id: "terms" }, { id: "22222222-2222-2222-2222-222222222222", workspace_id: "w", item_id: "ad" }],
  consents: ["privacy", "terms", "ad"].map((item_id) => ({ workspace_id: "w", contact_id: "c1", item_id, status: "granted", text_id: null })),
};
function q(table: string) {
  const f: ((r: Row) => boolean)[] = [];
  let lim = Infinity, upd: Row | null = null;
  const run = () => (T[table] ?? []).filter((x) => f.every((g) => g(x))).slice(0, lim);
  const b: any = {
    select: () => b, order: () => b, limit: (n: number) => { lim = n; return b; }, or: () => b, not: () => b, range: () => b,
    eq: (k: string, v: any) => { f.push((r) => r[k] === v); return b; }, in: (k: string, v: any[]) => { f.push((r) => v.includes(r[k])); return b; },
    is: (k: string, v: any) => { f.push((r) => (r[k] ?? null) === v); return b; }, update: (p: Row) => { upd = p; return b; },
    single: () => Promise.resolve({ data: run()[0], error: null }), maybeSingle: () => Promise.resolve({ data: run()[0] ?? null, error: null }),
    then: (a: any, c: any) => { if (upd) run().forEach((r) => Object.assign(r, upd)); return Promise.resolve({ data: run(), count: run().length, error: null }).then(a, c); },
  };
  return b;
}
const marks: string[] = [];
const rpc = async (fn: string, a: Row) => {
  if (fn === "cmd_send_begin" || fn === "cmd_send_claim") return true;
  if (fn === "cmd_send_mark") { T.send_recipients.find((x) => x.id === a.p_recipient)!.status = a.p_status; marks.push(`${a.p_status}:${a.p_error ?? ""}`); }
  return 0;
};
const stub = (path: string, exports: Row) => { const p = require.resolve(path); require.cache[p] = { id: p, filename: p, loaded: true, exports } as never; };
require("../src/lib/db");
const must = (r: any) => r.data;
stub("../src/lib/db", { db: () => ({ from: q }), must, rpc, readIn: async (ids: any[], make: (p: any[]) => any) => (await make(ids)).data, readAll: async (make: () => any) => (await make()).data });
const { dispatchSend, consenterItems, termTenant } = require("../src/lib/send-data");
const { changeNoticeMail } = require("../src/lib/term-notify");
const { resultMail } = require("../src/lib/consent-notice-mail");
const { watchSends } = require("../src/lib/send-watch");
termTenant.ensure = async () => "t";

(async () => {
  // 1. 수신 거부 뒤의 법정 안내
  let n = 0;
  const dispatch = async (group_kind: string | null, group_key: string | null) => {
    const id = `s${n++}`;
    T.sends.push({ id, workspace_id: "w", group_kind, group_key, widget_id: "wa", status: "scheduled", scheduled_at: "2026-01-01T00:00:00Z", subject: "s", preheader: "", blocks: [{ type: "p", runs: [{ text: "x" }] }], links: {}, purpose: "general" });
    T.send_recipients.push({ id: `r-${id}`, send_id: id, workspace_id: "w", contact_id: "c1", email: "off@x.test", status: "queued", attempts: 0 });
    let got = 0;
    const res = await dispatchSend(id, async () => { got++; return { id: "m" }; }, async () => {});
    if (process.env.DBG) console.log(id, res, marks);
    return got;
  };
  ok((await dispatch("result", "2026-W01")) === 1, "처리 결과 통지는 메일을 끈 고객에게도 간다");
  ok((await dispatch("change", "11111111-1111-1111-1111-111111111111")) === 1, "약관 항목의 변경 고지는 메일을 끈 고객에게도 간다");
  ok((await dispatch("change", "22222222-2222-2222-2222-222222222222")) === 0, "광고 수신 동의 항목의 변경 고지는 메일 끔을 따른다");
  ok((await dispatch("reconfirm", "2026-01")) === 0, "2년 재확인은 메일 끔을 따른다");
  T.contact_identities[0].bounced_at = "2026-12-01T00:00:00Z";
  ok((await dispatch("result", "2026-W02")) === 0 && marks.at(-1) === "skipped:bounced", "반송 주소는 법정 안내에서도 뺀다");
  T.contact_identities[0].bounced_at = null;
  ok((await consenterItems("w", "terms")).length === 1 && (await consenterItems("w", "privacy")).length === 1, "약관 항목의 고지 대상과 사람 수에 메일을 끈 고객이 든다");
  ok((await consenterItems("w", "ad")).length === 0, "광고 수신 동의 항목의 고지 대상에서는 빠진다");

  // 4. 개인정보 수집, 이용 동의에는 동의 간주 문구가 없다
  const text = (key: string | null) => JSON.stringify(changeNoticeMail({ site: "가", itemName: "항목", effectiveOn: "2027-02-01", withdrawUrl: "https://x", templateKey: key, contact: "a@b.c" }).blocks);
  ok(!text("privacy").includes("동의하신 것으로 봅니다") && text("privacy").includes("새로 동의하신 경우에만 적용") && text("privacy").includes("지금까지 동의하신 내용이 그대로"), "privacy 는 새로 동의해야 적용된다고 적는다");
  ok(text(null).includes("동의하신 것으로 봅니다"), "이용약관처럼 template_key 가 없는 항목의 간주 문구는 그대로");

  // 2. 처리 결과 본문과 항목 이름
  const tpl = { subject: "광고 수신 동의 처리 결과", blocks: [{ type: "p", runs: [{ text: "요청하신 광고성 정보 수신 동의를 처리했습니다." }] }, { type: "p", runs: [{ text: "언제든지 철회할 수 있습니다." }] }] };
  const on = new Date("2026-12-10T00:00:00Z");
  const wd = JSON.stringify(resultMail(tpl, { site: "가" }, [{ key: "marketing_sms", kind: "withdrawn", on }]));
  ok(wd.includes("철회를 처리했습니다") && !wd.includes("철회할 수 있습니다") && wd.includes("문자 광고 수신 동의") && wd.includes("수신 동의 철회 처리 완료"), "철회 통지는 철회용 본문과 실제 항목 이름");
  const both = JSON.stringify(resultMail(tpl, { site: "가" }, [{ key: "marketing_email", kind: "granted", on }, { key: "night_ad", kind: "withdrawn", on }]));
  ok(both.includes("동의와 철회를 처리했습니다") && both.includes("메일 광고 수신 동의") && both.includes("야간 광고 수신 동의"), "섞이면 둘 다 처리했다고 적고 항목마다 표");
  ok(JSON.stringify(resultMail(tpl, { site: "가" }, [{ key: "marketing_email", kind: "granted", on }])).includes("수신 동의를 처리했습니다"), "동의 통지는 시스템 템플릿 문구 그대로");

  // 5. 큐가 멈췄던 일(2026-12-12 ~ 2027-01-01, worker_url 이 죽은 주소)
  const marked = new Map<string, number>(), mails: string[][] = [];
  const stalls = { queues: [{ queue: "jobs", count: 134, oldest: "2026-12-12T00:00:00Z" }], mails: [{ id: "send1", workspace: "proofer", kind: "change", scheduled_at: "2027-01-01T01:00:00Z", waiting: 4, reason: "late" }], notices: [] };
  const io = { stalls: async () => stalls, recent: async (keys: string[], since: Date) => new Set(keys.filter((k) => (marked.get(k) ?? 0) > since.getTime())), mark: async (keys: string[], at: Date) => keys.forEach((k) => marked.set(k, at.getTime())), alert: async (_t: string, lines: string[]) => { mails.push(lines); } };
  const t0 = new Date("2027-01-01T01:40:00Z"), later = (h: number) => new Date(t0.getTime() + h * 3600_000);
  ok((await watchSends(t0, { ...io, alert: async () => { throw new Error("ses"); } }).catch(() => null)) === null && !marked.size, "알림을 못 보내면 알린 것으로 치지 않는다");
  ok((await watchSends(t0, io)).alerted === 2 && mails.length === 1 && mails[0][0].includes("134건") && mails[0][1].includes("약관 변경 고지"), "멈춘 큐와 밀린 약관 메일을 한 통으로 알린다");
  ok((await watchSends(later(1), io)).alerted === 0 && mails.length === 1, "같은 상태는 반복해서 알리지 않는다");
  ok((await watchSends(later(25), io)).alerted === 2 && mails.length === 2, "하루가 지나도 그대로면 다시 알린다");
  ok((await watchSends(later(26), { ...io, stalls: async () => ({ queues: [], mails: [], notices: [] }) })).found === 0 && mails.length === 2, "정상이면 조용하다");
})();
