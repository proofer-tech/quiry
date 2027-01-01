// 도메인 추가-확인-삭제 모킹 시험(SDK 와 db 를 메모리 가짜로 바꿔 끼운다). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-send-domains.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
process.env.SES_REGION = "ap-northeast-2"; process.env.SES_CONFIGURATION_SET = "quiry-send";
process.env.SES_TENANT_REPUTATION_POLICY = "p";
type Row = Record<string, any>;
const T: Record<string, Row[]> = { workspaces: [{ id: "w1", send_provider: "resend", ses_tenant_name: null, ses_tenant_arn: null, send_paused: false, send_pause_reason: null, send_domain_id: null, send_from_local: null }, { id: "w2", send_provider: "ses", ses_tenant_name: "ws-w2", ses_tenant_arn: "arn:aws:ses:ap-northeast-2:111:tenant/ws-w2/t2", send_paused: false }], send_mail_domains: [] };
T.workspaces.push({ id: "w3", plan: "free", ses_tenant_name: "ws-w3", ses_tenant_arn: "arn:aws:ses:ap-northeast-2:111:tenant/ws-w3/t3", send_paused: false });
const events: Row[] = []; let seq = 0;
const cp = (r: any) => ({ ...r, data: r.data && JSON.parse(JSON.stringify(r.data)) });
T.send_senders = [];
function q(table: string) {
  let op = "select", patch: Row = {}; const f: [string, any][] = [], n: [string, any][] = [];
  const run = () => {
    const rows = T[table].filter((r) => f.every(([k, v]) => r[k] === v) && n.every(([k, v]) => r[k] !== v));
    if (op === "insert") { if (T[table].some((r) => r.domain === patch.domain && r.workspace_id === patch.workspace_id)) return { data: null, error: { code: "23505", message: "dup" } }; const r = { id: "d" + ++seq, status: "pending", dkim_status: null, mail_from_status: null, dns_records: [], ...patch }; T[table].push(r); return { data: r, error: null }; }
    if (op === "update") { rows.forEach((r) => Object.assign(r, patch)); return { data: rows, error: null }; }
    if (op === "delete") { T[table] = T[table].filter((r) => !rows.includes(r)); return { data: rows, error: null }; }
    return { data: rows, error: null };
  };
  const b: any = { select: () => b, insert: (v: Row) => { op = "insert"; patch = v; return b; }, update: (v: Row) => { op = "update"; patch = v; return b; }, delete: () => { op = "delete"; return b; }, eq: (k: string, v: any) => { f.push([k, v]); return b; }, neq: (k: string, v: any) => { n.push([k, v]); return b; },
    maybeSingle: () => { const r = cp(run()); return Promise.resolve({ data: Array.isArray(r.data) ? r.data[0] ?? null : r.data, error: r.error }); }, then: (a: any, c: any) => Promise.resolve(cp(run())).then(a, c) };
  return b;
}
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
require.cache[dbPath]!.exports = { db: () => ({ from: q }), must: (r: any) => { if (r.error) throw new Error(r.error.message); return r.data; }, rpc: async (_fn: string, a: Row) => { events.push(a); return null; } };
// 가짜 SES: Get 은 없는 identity 에 NotFoundException. ids 에 미리 넣으면 "이미 SES 에 있던 identity" 다.
const ids: Record<string, any> = {}; let dkim = "PENDING", mf = "PENDING";
const calls: string[] = [];
const api = { send: async (c: any) => {
  const n = c.constructor.name.replace("Command", ""), d = c.input.EmailIdentity;
  calls.push(n + ":" + (d ?? c.input.TenantName ?? ""));
  if (n === "CreateTenant") return { TenantArn: "arn:aws:ses:ap-northeast-2:111:tenant/ws-w1/t1", TenantId: "t1" };
  if (n === "CreateEmailIdentity") { if (ids[d]) throw Object.assign(new Error("x"), { name: "AlreadyExistsException" }); ids[d] = { mailFrom: null }; }
  if (n === "PutEmailIdentityMailFromAttributes") ids[d].mailFrom = c.input.MailFromDomain;
  if (n === "GetEmailIdentity") { if (!ids[d]) throw Object.assign(new Error("nf"), { name: "NotFoundException" }); return { DkimAttributes: { Status: dkim, Tokens: ["a1", "b2", "c3"] }, MailFromAttributes: { MailFromDomain: ids[d].mailFrom, MailFromDomainStatus: mf } }; }
  return {};
} };
const dns: Record<string, string[]> = {};
const txt = async (name: string) => dns[name] ?? [];
const sesChanges = () => calls.filter((x) => /^(CreateEmailIdentity|PutEmailIdentityMailFromAttributes|DeleteEmailIdentity|CreateTenantResourceAssociation):/.test(x));
(async () => {
  const S = require("../src/lib/send-domains");
  const rowOf = (w: string, d: string) => T.send_mail_domains.find((x: any) => x.workspace_id === w && x.domain === d);
  const putTxt = (w: string, d: string) => { dns["_quiry." + d] = ["quiry-verify=" + rowOf(w, d).ownership_key]; };
  const w1 = T.workspaces[0];

  // 1. 등록: SES 를 부르지 않고 TXT 안내만 만든다
  const r = await S.addDomain("w1", "Shop.Example.com.", { type: "operator" }, api);
  ok(calls.length === 0 && r.status === "pending" && r.txt_status === "pending", "등록은 SES 호출 0건, pending");
  ok(/^[0-9a-f]{48}$/.test(r.ownership_key) && r.dns_records.some((x: any) => x.purpose === "ownership" && x.name === "_quiry.shop.example.com" && x.value === "quiry-verify=" + r.ownership_key && x.required), "키와 _quiry TXT 안내");
  ok(events.map((e) => e.p_type).join() === "send.domain_added", "send.domain_added 발행");
  const again = await S.addDomain("w1", "shop.example.com", {}, api);
  ok(again.id === r.id && again.ownership_key === r.ownership_key && T.send_mail_domains.length === 1 && events.length === 1, "다시 등록해도 같은 행, 같은 키");
  for (const good of ["quiry.me", "proofer.tech", "send.quiry.me"]) { const x = await S.normalizeDomain(good); ok(x === good, "예약 없이 형식만 본다 " + good); }
  let e0 = ""; try { S.normalizeDomain("not a domain"); } catch (x) { e0 = (x as Error).message; } ok(e0 === "domain_invalid", "형식 오류는 domain_invalid");

  // 2. TXT 가 없거나 키가 다르면 pending 이고 SES 호출 0건
  dkim = "SUCCESS"; mf = "SUCCESS";
  let c = await S.checkDomain("w1", "shop.example.com", {}, api, txt);
  ok(c.status === "pending" && c.txt_status === "pending" && calls.length === 0, "TXT 없음: pending, SES 0건");
  dns["_quiry.shop.example.com"] = ["quiry-verify=wrong", "v=spf1 -all"];
  c = await S.checkDomain("w1", "shop.example.com", {}, api, txt);
  ok(c.status === "pending" && calls.length === 0, "키가 다른 TXT: pending, SES 0건");

  // 3. TXT 통과 + DKIM 대기: pending, 그 뒤 DKIM 통과: verified
  putTxt("w1", "shop.example.com"); dkim = "PENDING"; mf = "PENDING";
  c = await S.checkDomain("w1", "shop.example.com", {}, api, txt);
  ok(c.status === "pending" && c.txt_status === "success" && c.txt_verified_at, "TXT 만 통과하면 pending");
  ok(calls.join() === "CreateTenant:ws-w1,PutTenantSuppressionAttributes:ws-w1,UpdateReputationEntityPolicy:,CreateTenantResourceAssociation:ws-w1,CreateTenantResourceAssociation:ws-w1,GetEmailIdentity:shop.example.com,CreateEmailIdentity:shop.example.com,PutEmailIdentityMailFromAttributes:shop.example.com,CreateTenantResourceAssociation:ws-w1,GetEmailIdentity:shop.example.com", "TXT 확인 뒤에만 enableSes, identity 생성, MAIL FROM, 연결");
  ok(c.dns_records.filter((x: any) => x.purpose === "dkim").length === 3 && c.dns_records.some((x: any) => x.purpose === "ownership"), "확인 뒤 DKIM 안내가 채워진다");
  dkim = "SUCCESS"; events.length = 0;
  c = await S.checkDomain("w1", "shop.example.com", {}, api, txt);
  ok(c.status === "verified" && c.verified_at && events.map((e) => e.p_type).join() === "send.domain_verified", "TXT 와 DKIM 이 모두 통과하면 verified");
  await S.checkDomain("w1", "shop.example.com", {}, api, txt); ok(events.length === 1, "같은 상태 재확인은 이벤트 없음");

  // 4. DKIM 이 깨지면 정지, 돌아오면 해제, 다른 사유 정지는 보존
  dkim = "FAILED"; events.length = 0;
  c = await S.checkDomain("w1", "shop.example.com", {}, api, txt);
  ok(c.status === "failed" && w1.send_paused === true && w1.send_pause_reason === "domain_unverified" && events[0].p_type === "send.domain_failed", "DKIM 이 풀리면 domain_unverified 로 정지");
  dkim = "SUCCESS"; await S.checkDomain("w1", "shop.example.com", {}, api, txt);
  ok(w1.send_paused === false && w1.send_pause_reason === null, "돌아오면 그 사유 정지를 푼다");
  dkim = "FAILED"; await S.checkDomain("w1", "shop.example.com", {}, api, txt); Object.assign(w1, { send_pause_reason: "tenant_suspended" }); dkim = "SUCCESS";
  await S.checkDomain("w1", "shop.example.com", {}, api, txt);
  ok(w1.send_paused === true && w1.send_pause_reason === "tenant_suspended", "다른 사유 정지는 건드리지 않는다");
  Object.assign(w1, { send_paused: false, send_pause_reason: null });
  mf = "FAILED"; c = await S.checkDomain("w1", "shop.example.com", {}, api, txt);
  ok(c.status === "verified" && c.mail_from_status === "failed", "MAIL FROM 실패여도 DKIM 성공이면 verified");
  const puts = () => calls.filter((x: string) => x.startsWith("PutEmailIdentityMailFromAttributes")).length;
  mf = "PENDING"; calls.length = 0; await S.checkDomain("w1", "shop.example.com", { type: "system", via: "cron" }, api, txt); ok(puts() === 0, "cron 확인은 MAIL FROM 을 재시작하지 않는다");
  calls.length = 0; await S.checkDomain("w1", "shop.example.com", { type: "operator" }, api, txt); ok(puts() === 1, "사람 확인은 우리 MAIL FROM 을 재시작한다");

  // 5. 이미 SES 에 있던 identity: TXT 없으면 아무것도 바꾸지 않고, TXT 가 있어도 만들거나 바꾸지 않고 읽기만 한다
  ids["pre.example.com"] = { mailFrom: "bounce.example.net" }; dkim = "SUCCESS"; mf = "SUCCESS"; calls.length = 0;
  await S.addDomain("w2", "pre.example.com", {}, api);
  c = await S.checkDomain("w2", "pre.example.com", {}, api, txt);
  ok(c.status === "pending" && calls.length === 0, "TXT 없는 워크스페이스는 SES 에 이미 인증된 도메인도 verified 가 아니고 SES 호출이 0건");
  putTxt("w2", "pre.example.com"); c = await S.checkDomain("w2", "pre.example.com", { type: "operator" }, api, txt);
  ok(c.status === "verified" && !calls.some((x) => /^(CreateEmailIdentity|PutEmailIdentityMailFromAttributes|DeleteEmailIdentity):/.test(x)) && ids["pre.example.com"].mailFrom === "bounce.example.net", "TXT 뒤에도 기존 identity 를 만들거나 MAIL FROM 을 바꾸지 않는다");

  // 6. 한도
  ok((await S.addDomain("w3", "one.org", {}, api)).workspace_id === "w3", "Free 는 첫 도메인 허용");
  let e3 = ""; try { await S.addDomain("w3", "two.org", {}, api); } catch (x) { e3 = (x as Error).message; } ok(e3 === "domain_limit", "Free 는 두 번째 도메인을 서버에서 거절");
  ok((await S.addDomain("w3", "one.org", {}, api)).domain === "one.org", "Free 도 가진 도메인을 다시 부르는 것은 허용");

  // 7. 선점 이전: 미인증 선점은 소유자가 인증하면 넘어오고, verified 는 넘어가지 않는다
  const squat = await S.addDomain("w1", "claim.example.com", {}, api);
  w1.send_domain_id = squat.id; w1.send_from_local = "hi";
  const mine = await S.addDomain("w2", "claim.example.com", {}, api);
  ok(squat.ownership_key !== mine.ownership_key && T.send_mail_domains.filter((x: any) => x.domain === "claim.example.com").length === 2, "같은 도메인 pending 은 워크스페이스마다 따로, 키가 다르다");
  dns["_quiry.claim.example.com"] = ["quiry-verify=" + mine.ownership_key]; dkim = "PENDING";
  c = await S.checkDomain("w2", "claim.example.com", {}, api, txt);
  ok(c.workspace_id === "w2" && c.txt_status === "success" && !rowOf("w1", "claim.example.com") && w1.send_domain_id === null && w1.send_from_local === null, "소유자가 확인하면 선점 행과 연결이 정리되고 넘어온다");
  dkim = "SUCCESS"; await S.checkDomain("w2", "claim.example.com", {}, api, txt);
  let e4 = ""; calls.length = 0; try { await S.addDomain("w1", "claim.example.com", {}, api); } catch (x) { e4 = (x as Error).message; }
  ok(e4 === "domain_taken" && calls.length === 0, "verified 도메인은 다른 워크스페이스가 등록하지 못한다(SES 0건)");
  T.send_mail_domains.push({ id: "dx", workspace_id: "w3", domain: "claim.example.com", status: "pending", ownership_key: "zz", txt_status: "pending", dns_records: [] });
  dns["_quiry.claim.example.com"] = ["quiry-verify=zz"]; let e5 = "";
  try { await S.checkDomain("w3", "claim.example.com", {}, api, txt); } catch (x) { e5 = (x as Error).message; }
  ok(e5 === "domain_taken" && rowOf("w2", "claim.example.com").status === "verified" && calls.length === 0, "다른 워크스페이스가 인증해도 verified 도메인은 안 넘어간다");
  T.send_mail_domains = T.send_mail_domains.filter((x: any) => x.id !== "dx");

  // 8. 백필된 verified(txt success) 는 TXT 없이도 내려가지 않고, DKIM 이 깨지면 failed
  T.send_mail_domains.push({ id: "bf", workspace_id: "w2", domain: "legacy.example.com", status: "verified", dkim_status: "success", mail_from_status: "success", ownership_key: "k", txt_status: "success", dns_records: [] });
  ids["legacy.example.com"] = { mailFrom: "mail.legacy.example.com" }; dkim = "SUCCESS";
  const noTxt = async () => { throw new Error("TXT 조회 금지"); };
  c = await S.checkDomain("w2", "legacy.example.com", { type: "system", via: "cron" }, api, noTxt);
  ok(c.status === "verified" && c.txt_status === "success", "백필된 verified 는 TXT 조회 없이 verified 로 남는다");
  dkim = "FAILED"; c = await S.checkDomain("w2", "legacy.example.com", { type: "system", via: "cron" }, api, noTxt);
  ok(c.status === "failed", "DKIM 이 깨졌을 때만 failed");

  // 9. 삭제: 시스템 identity 는 SES 삭제 0건, 일반 도메인은 삭제, TXT 전 행은 SES 0건
  dkim = "SUCCESS"; ids["send.quiry.me"] = { mailFrom: null };
  await S.addDomain("w2", "send.quiry.me", {}, api); putTxt("w2", "send.quiry.me");
  await S.checkDomain("w2", "send.quiry.me", {}, api, txt); calls.length = 0;
  await S.removeDomain("w2", "send.quiry.me", {}, api);
  ok(!calls.some((x) => x.startsWith("DeleteEmailIdentity")) && !rowOf("w2", "send.quiry.me"), "시스템 identity 를 지워도 SES 삭제 호출 0건, 행은 지운다");
  for (const d of ["chat.quiry.me", "term.quiry.me"]) {
    ids[d] = { mailFrom: null };
    await S.addDomain("w2", d, {}, api); putTxt("w2", d); await S.checkDomain("w2", d, {}, api, txt); calls.length = 0;
    await S.removeDomain("w2", d, {}, api);
    ok(calls.join() === (d === "term.quiry.me" ? "" : "DeleteTenantResourceAssociation:ws-w2") && !rowOf("w2", d), d + " 행을 지워도 identity 는 남고, term 은 tenant 연결도 남는다");
  }
  // term.quiry.me 행이 다른 워크스페이스로 넘어갈 때도 앞 워크스페이스 tenant 의 연결은 남는다
  T.send_mail_domains.push({ id: "tq", workspace_id: "w3", domain: "term.quiry.me", status: "failed", ownership_key: "k3", txt_status: "success", dns_records: [] });
  await S.addDomain("w2", "term.quiry.me", {}, api); putTxt("w2", "term.quiry.me"); calls.length = 0;
  await S.checkDomain("w2", "term.quiry.me", {}, api, txt);
  ok(!rowOf("w3", "term.quiry.me") && !calls.some((x) => x.startsWith("Delete")), "term.quiry.me 선점 이전도 tenant 연결을 끊지 않는다");
  w1.send_domain_id = r.id; w1.send_from_local = "hello"; events.length = 0; calls.length = 0;
  await S.removeDomain("w1", "shop.example.com", {}, api);
  ok(calls.join() === "DeleteTenantResourceAssociation:ws-w1,DeleteEmailIdentity:shop.example.com", "일반 도메인은 연결 해제 -> identity 삭제");
  ok(!rowOf("w1", "shop.example.com") && w1.send_domain_id === null && w1.send_from_local === null && events[0].p_type === "send.domain_removed", "행 삭제, 설정 비움, 이벤트");
  await S.addDomain("w1", "unverified.example.com", {}, api); calls.length = 0;
  await S.removeDomain("w1", "unverified.example.com", {}, api); ok(calls.length === 0, "TXT 전 행 삭제는 SES 0건");
  await S.removeDomain("w1", "shop.example.com", {}, api); ok(true, "없는 도메인 삭제는 조용히 끝난다");
})();
