// 도메인 추가-확인-삭제 모킹 시험(SDK 와 db 를 메모리 가짜로 바꿔 끼운다). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-send-domains.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
process.env.SES_REGION = "ap-northeast-2"; process.env.SES_CONFIGURATION_SET = "quiry-send";
process.env.SES_TENANT_REPUTATION_POLICY = "p";
type Row = Record<string, any>;
const T: Record<string, Row[]> = { workspaces: [{ id: "w1", send_provider: "resend", ses_tenant_name: null, ses_tenant_arn: null, send_paused: false, send_pause_reason: null, send_domain_id: null, send_from_local: null }, { id: "w2", send_provider: "ses", ses_tenant_name: "ws-w2", ses_tenant_arn: "arn:aws:ses:ap-northeast-2:111:tenant/ws-w2/t2", send_paused: false }], send_mail_domains: [] };
T.workspaces.push({ id: "w3", plan: "free", ses_tenant_name: "ws-w3", ses_tenant_arn: "arn:aws:ses:ap-northeast-2:111:tenant/ws-w3/t3", send_paused: false });
const events: Row[] = []; let seq = 0;
const cp = (r: any) => ({ ...r, data: r.data && JSON.parse(JSON.stringify(r.data)) });
function q(table: string) {
  let op = "select", patch: Row = {}; const f: [string, any][] = [];
  const run = () => {
    const rows = T[table].filter((r) => f.every(([k, v]) => r[k] === v));
    if (op === "insert") { if (T[table].some((r) => r.domain === patch.domain)) return { data: null, error: { code: "23505", message: "dup" } }; const r = { id: "d" + ++seq, status: "pending", dkim_status: null, mail_from_status: null, dns_records: [], ...patch }; T[table].push(r); return { data: r, error: null }; }
    if (op === "update") { rows.forEach((r) => Object.assign(r, patch)); return { data: rows, error: null }; }
    if (op === "delete") { T[table] = T[table].filter((r) => !rows.includes(r)); return { data: rows, error: null }; }
    return { data: rows, error: null };
  };
  const b: any = { select: () => b, insert: (v: Row) => { op = "insert"; patch = v; return b; }, update: (v: Row) => { op = "update"; patch = v; return b; }, delete: () => { op = "delete"; return b; }, eq: (k: string, v: any) => { f.push([k, v]); return b; },
    maybeSingle: () => { const r = cp(run()); return Promise.resolve({ data: Array.isArray(r.data) ? r.data[0] ?? null : r.data, error: r.error }); }, then: (a: any, c: any) => Promise.resolve(cp(run())).then(a, c) };
  return b;
}
const dbPath = require.resolve("../src/lib/db"); require("../src/lib/db");
require.cache[dbPath]!.exports = { db: () => ({ from: q }), must: (r: any) => { if (r.error) throw new Error(r.error.message); return r.data; }, rpc: async (_fn: string, a: Row) => { events.push(a); return null; } };
const ids: Record<string, any> = {}; let dkim = "PENDING", mf = "PENDING";
const calls: string[] = [];
const api = { send: async (c: any) => {
  const n = c.constructor.name.replace("Command", ""); calls.push(n + ":" + (c.input.EmailIdentity ?? c.input.TenantName ?? ""));
  if (n === "CreateTenant") return { TenantArn: "arn:aws:ses:ap-northeast-2:111:tenant/ws-w1/t1", TenantId: "t1" };
  if (n === "CreateEmailIdentity") { if (ids[c.input.EmailIdentity]) throw Object.assign(new Error("x"), { name: "AlreadyExistsException" }); ids[c.input.EmailIdentity] = c.input; }
  if (n === "GetEmailIdentity") return { DkimAttributes: { Status: dkim, Tokens: ["a1", "b2", "c3"] }, MailFromAttributes: { MailFromDomainStatus: mf } };
  return {};
} };
(async () => {
  const S = require("../src/lib/send-domains");
  const r = await S.addDomain("w1", "Shop.Example.com.", { type: "operator" }, api);
  ok(calls.join() === "CreateTenant:ws-w1,PutTenantSuppressionAttributes:ws-w1,UpdateReputationEntityPolicy:,CreateTenantResourceAssociation:ws-w1,CreateEmailIdentity:shop.example.com,PutEmailIdentityMailFromAttributes:shop.example.com,CreateTenantResourceAssociation:ws-w1,GetEmailIdentity:shop.example.com", "SES 워크스페이스가 아니면 enableSes 먼저, 그다음 identity -> MAIL FROM -> 연결 -> 조회");
  const ci = ids["shop.example.com"]; ok(ci.ConfigurationSetName === "quiry-send" && ci.DkimSigningAttributes.NextSigningKeyLength === "RSA_2048_BIT", "설정 세트와 RSA 2048");
  const rec = r.dns_records;
  ok(rec.length === 7 && rec[0].name === "a1._domainkey.shop.example.com" && rec[0].value === "a1.dkim.amazonses.com" && rec[0].type === "CNAME", "DKIM CNAME 3개");
  ok(rec[3].type === "MX" && rec[3].name === "mail.shop.example.com" && rec[3].priority === 10 && rec[3].value === "feedback-smtp.ap-northeast-2.amazonses.com", "MAIL FROM MX");
  ok(rec[4].value === "v=spf1 include:amazonses.com ~all" && rec[5].name === "_dmarc.shop.example.com" && rec[5].value === "v=DMARC1; p=none;" && !rec[5].required, "SPF TXT 와 권장 DMARC");
  ok(events.map((e) => e.p_type).join() === "send.domain_added", "send.domain_added 발행");
  const again = await S.addDomain("w1", "shop.example.com", {}, api);
  ok(again.id === r.id && T.send_mail_domains.length === 1 && events.length === 1, "다시 추가해도 같은 결과, 행과 이벤트가 늘지 않는다");
  for (const bad of ["send.quiry.me", "x.send.quiry.me", "send-test.proofer.tech", "no-reply.proofer.tech"]) { let e = ""; try { await S.addDomain("w1", bad, {}, api); } catch (x) { e = (x as Error).message; } ok(e === "domain_reserved", "거절 " + bad); }
  let e2 = ""; try { await S.addDomain("w2", "shop.example.com", {}, api); } catch (x) { e2 = (x as Error).message; } ok(e2 === "domain_taken", "다른 워크스페이스가 쓰는 도메인 거절");
  ok((await S.addDomain("w3", "one.org", {}, api)).workspace_id === "w3", "Free 는 첫 도메인 허용");
  let e3 = ""; try { await S.addDomain("w3", "two.org", {}, api); } catch (x) { e3 = (x as Error).message; } ok(e3 === "domain_limit", "Free 는 두 번째 도메인을 서버에서 거절");
  ok((await S.addDomain("w3", "one.org", {}, api)).domain === "one.org", "Free 도 가진 도메인을 다시 부르는 것은 허용");
  const before = calls.length;
  ok((await S.addDomain("w2", "other.org", {}, api)).workspace_id === "w2" && !calls.slice(before).some((x: string) => x.startsWith("CreateTenant:")), "이미 SES 인 워크스페이스는 enableSes 를 부르지 않는다");
  events.length = 0; dkim = "SUCCESS"; mf = "SUCCESS";
  let c = await S.checkDomain("w1", "shop.example.com", {}, api);
  ok(c.status === "verified" && c.verified_at && events.map((e) => e.p_type).join() === "send.domain_verified", "둘 다 성공이면 verified 와 이벤트");
  await S.checkDomain("w1", "shop.example.com", {}, api); ok(events.length === 1, "같은 상태 재확인은 이벤트 없음");
  dkim = "FAILED"; events.length = 0;
  c = await S.checkDomain("w1", "shop.example.com", {}, api);
  const w1 = T.workspaces[0];
  ok(c.status === "failed" && w1.send_paused === true && w1.send_pause_reason === "domain_unverified" && events[0].p_type === "send.domain_failed", "인증이 풀리면 domain_unverified 로 정지");
  dkim = "SUCCESS";
  await S.checkDomain("w1", "shop.example.com", {}, api);
  ok(w1.send_paused === false && w1.send_pause_reason === null, "돌아오면 그 사유 정지를 푼다");
  dkim = "FAILED"; await S.checkDomain("w1", "shop.example.com", {}, api); Object.assign(w1, { send_pause_reason: "tenant_suspended" }); dkim = "SUCCESS";
  await S.checkDomain("w1", "shop.example.com", {}, api);
  ok(w1.send_paused === true && w1.send_pause_reason === "tenant_suspended", "다른 사유 정지는 건드리지 않는다");
  dkim = "SUCCESS"; mf = "PENDING"; events.length = 0;
  c = await S.checkDomain("w1", "shop.example.com", {}, api);
  ok(c.status === "verified", "DKIM 성공 + MAIL FROM 대기 -> verified");
  mf = "FAILED"; c = await S.checkDomain("w1", "shop.example.com", {}, api);
  ok(c.status === "verified" && c.mail_from_status === "failed" && !events.some((e) => e.p_type === "send.domain_failed"), "MAIL FROM 실패여도 DKIM 성공이면 verified, failed 이벤트 없음");
  const puts = () => calls.filter((x: string) => x.startsWith("PutEmailIdentityMailFromAttributes")).length;
  dkim = "SUCCESS"; mf = "PENDING"; calls.length = 0;
  await S.checkDomain("w1", "shop.example.com", { type: "system", via: "cron" }, api); ok(puts() === 0, "cron 확인은 MAIL FROM 을 재시작하지 않는다");
  calls.length = 0; await S.checkDomain("w1", "shop.example.com", { type: "operator" }, api); ok(puts() === 1 && calls.indexOf("PutEmailIdentityMailFromAttributes:shop.example.com") < calls.indexOf("GetEmailIdentity:shop.example.com"), "사람 확인 + MAIL FROM 대기면 읽기 전에 재시작");
  mf = "SUCCESS"; await S.checkDomain("w1", "shop.example.com", {}, api); calls.length = 0; await S.checkDomain("w1", "shop.example.com", {}, api); ok(puts() === 0, "MAIL FROM success 면 재시작하지 않는다");
  mf = "PENDING"; await S.checkDomain("w1", "shop.example.com", {}, api); const ap = api.send; api.send = async (c: any) => { if (c.constructor.name.startsWith("PutEmailIdentityMailFrom")) throw new Error("boom"); return ap(c); };
  dkim = "SUCCESS"; c = await S.checkDomain("w1", "shop.example.com", {}, api); api.send = ap; ok(c.status === "verified", "재시작 실패해도 상태 읽기와 판정은 계속");
  dkim = "FAILED"; mf = "SUCCESS"; c = await S.checkDomain("w1", "shop.example.com", {}, api);
  ok(c.status === "failed", "DKIM 실패 -> failed");
  dkim = "SUCCESS"; mf = "SUCCESS";
  w1.send_domain_id = r.id; w1.send_from_local = "hello"; events.length = 0; calls.length = 0;
  await S.removeDomain("w1", "shop.example.com", {}, api);
  ok(calls.join() === "DeleteTenantResourceAssociation:ws-w1,DeleteEmailIdentity:shop.example.com", "연결 해제 -> identity 삭제");
  ok(T.send_mail_domains.every((d) => d.domain !== "shop.example.com") && w1.send_domain_id === null && w1.send_from_local === null && events[0].p_type === "send.domain_removed", "행 삭제, 설정 비움, 이벤트");
  await S.removeDomain("w1", "shop.example.com", {}, api); ok(true, "없는 도메인 삭제는 조용히 끝난다");
  // 예약 도메인과 일반 도메인
  const reserved = async (w: string, d: string) => { try { await S.addDomain(w, d, {}, api); return ""; } catch (x) { return (x as Error).message; } };
  process.env.SES_FROM_DOMAIN = "mail.example.org"; process.env.MAIL_FROM = "Quiry <no-reply@alert.example.net>";
  calls.length = 0;
  for (const bad of ["send.quiry.me", "a.send.quiry.me", "proofer.tech", "send-test.proofer.tech", "x.no-reply.proofer.tech", "mail.example.org", "alert.example.net", "z.alert.example.net"]) ok(await reserved("w1", bad) === "domain_reserved", "거절 " + bad);
  ok(calls.length === 0, "예약 도메인 추가는 SES 호출 0건");
  for (const bad of ["send.quiry.me", "proofer.tech", "no-reply.proofer.tech", "mail.example.org"]) { let e = ""; try { await S.removeDomain("w1", bad, {}, api); } catch (x) { e = (x as Error).message; } ok(e === "domain_reserved", "삭제 거절 " + bad); }
  ok(calls.length === 0, "예약 도메인 삭제도 SES 호출 0건");
  dkim = "PENDING"; mf = "PENDING";
  for (const good of ["quiry.me", "foo.quiry.me"]) { const r = await S.addDomain("w1", good, {}, api); ok(r.domain === good && r.status === "pending", "일반 등록 " + good); }
  ok(calls.includes("CreateEmailIdentity:quiry.me"), "quiry.me 는 identity 를 만든다");
  const rowOf = (d: string) => T.send_mail_domains.find((x: any) => x.domain === d);
  const k1 = rowOf("quiry.me").ownership_key, k2 = rowOf("foo.quiry.me").ownership_key;
  ok(/^[0-9a-f]{48}$/.test(k1) && k1 !== k2, "소유 확인 키는 192비트 난수이고 행마다 다르다");
  await S.addDomain("w1", "quiry.me", {}, api);
  ok(rowOf("quiry.me").ownership_key === k1, "같은 워크스페이스가 다시 등록해도 키가 같다");
  const txt = rowOf("quiry.me").dns_records.find((x: any) => x.purpose === "ownership");
  ok(txt && txt.type === "TXT" && txt.name === "_quiry.quiry.me" && txt.value === "quiry-verify=" + k1 && txt.required === true, "dns_records 에 _quiry TXT");
  ok(rowOf("quiry.me").txt_status === "pending" && rowOf("quiry.me").status === "pending", "TXT 미확인 상태로 시작, 판정은 DKIM 그대로");
  calls.length = 0;
  ok(await reserved("w2", "foo.quiry.me") === "domain_taken" && calls.length === 0, "다른 워크스페이스가 등록한 도메인은 SES 호출 없이 domain_taken");
})();
