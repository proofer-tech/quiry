// SES tenant 켜기 모킹 시험(SDK 와 db 를 가짜로 바꿔 끼운다). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-ses-tenant.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
process.env.SES_REGION = "ap-northeast-2"; process.env.SES_CONFIGURATION_SET = "quiry-send";
process.env.SES_TENANT_REPUTATION_POLICY = "arn:aws:ses:ap-northeast-2:aws:reputation-policy/standard"; process.env.SES_SENDER_IDENTITY = "send-test.proofer.tech";
const updates: Record<string, unknown>[] = [];
const b: Record<string, unknown> = {};
b.update = (v: Record<string, unknown>) => { updates.push(v); return b; };
let ws: Record<string, unknown> | null = null; // ensureTermTenant 가 읽는 워크스페이스 행
b.eq = () => b; b.select = () => Object.assign(Promise.resolve({ data: [{ id: "w1" }], error: null }), { eq: () => ({ maybeSingle: async () => ({ data: ws, error: null }) }) });
const dbPath = require.resolve("../src/lib/db");
require("../src/lib/db");
require.cache[dbPath]!.exports = { db: () => ({ from: () => b }), must: (r: { data: unknown }) => r.data };
const T = { TenantName: "ws-w1", TenantId: "tn-1", TenantArn: "arn:aws:ses:ap-northeast-2:111:tenant/ws-w1/tn-1" };
const mk = (again: boolean) => {
  const calls: { n: string; i: Record<string, unknown> }[] = [];
  return { calls, send: async (c: { constructor: { name: string }; input: Record<string, unknown> }) => {
    const n = c.constructor.name; calls.push({ n, i: c.input });
    if (again && (n === "CreateTenantCommand" || n === "CreateTenantResourceAssociationCommand")) throw Object.assign(new Error("x"), { name: "AlreadyExistsException" });
    if (n === "CreateTenantCommand") return T;
    if (n === "GetTenantCommand") return { Tenant: T };
    return {};
  } };
};
(async () => {
  const { enableSes } = require("../src/lib/ses-tenant");
  const a = mk(false);
  const r1 = await enableSes("w1", a);
  const names = a.calls.map((c) => c.n.replace("Command", ""));
  ok(names.join() === "CreateTenant,PutTenantSuppressionAttributes,UpdateReputationEntityPolicy,CreateTenantResourceAssociation,CreateTenantResourceAssociation,CreateTenantResourceAssociation", "tenant 생성 -> 차단 -> 평판 정책 -> 설정 세트 -> identity 둘 순서");
  const sup = a.calls[1].i; ok(sup.SuppressionScope === "TENANT" && (sup.SuppressedReasons as string[]).join() === "BOUNCE,COMPLAINT", "차단 목록 TENANT, BOUNCE+COMPLAINT");
  ok(a.calls[2].i.ReputationEntityPolicy === process.env.SES_TENANT_REPUTATION_POLICY && a.calls[2].i.ReputationEntityReference === T.TenantArn, "평판 정책을 tenant ARN 에 명시");
  ok(String(a.calls[3].i.ResourceArn).endsWith("configuration-set/quiry-send") && String(a.calls[4].i.ResourceArn).endsWith("identity/send-test.proofer.tech"), "설정 세트와 공용 identity 연결");
  const TERM = "arn:aws:ses:ap-northeast-2:111:identity/term.quiry.me";
  ok(a.calls[5].i.ResourceArn === TERM && a.calls[5].i.TenantName === "ws-w1", "새 tenant 에 term.quiry.me 연결");
  ok(updates[0].ses_tenant_arn === T.TenantArn && updates[0].ses_tenant_id === T.TenantId && updates[0].ses_tenant_name === T.TenantName && updates[1].send_provider === "ses", "ARN 과 ID 저장(조립 없음), send_provider=ses");
  updates.length = 0;
  const bb = mk(true);
  const r2 = await enableSes("w1", bb);
  ok(JSON.stringify(r1) === JSON.stringify(r2) && bb.calls.some((c) => c.n === "GetTenantCommand") && updates[0].ses_tenant_arn === T.TenantArn, "이미 있음 응답이어도 같은 결과(GetTenant 로 수렴)");
  let err = ""; try { await enableSes("w1", { send: async () => { throw Object.assign(new Error("boom"), { name: "AccessDenied" }); } }); } catch (e) { err = (e as Error).message; }
  ok(err === "boom", "이미 있음이 아닌 오류는 그대로 올린다");

  // ensureTermTenant: 이미 있는 tenant 는 term.quiry.me 연결만 하고, 없거나 켜다 만 tenant 는 enableSes 로 마저 켠다
  const { ensureTermTenant } = require("../src/lib/ses-tenant");
  const short = (m: { calls: { n: string }[] }) => m.calls.map((c) => c.n.replace("Command", "")).join();
  const fails = async (name: string) => { try { await ensureTermTenant("w1", { send: async () => { throw Object.assign(new Error(name), { name }); } }); return ""; } catch (e) { return (e as Error).message; } };
  ws = { ses_tenant_name: "ws-old", ses_tenant_arn: T.TenantArn, send_provider: "ses" }; updates.length = 0;
  const c1 = mk(false);
  ok(await ensureTermTenant("w1", c1) === "ws-old" && short(c1) === "CreateTenantResourceAssociation" && c1.calls[0].i.ResourceArn === TERM && c1.calls[0].i.TenantName === "ws-old" && !updates.length, "있는 tenant 는 연결만 하고 저장된 이름을 돌려준다");
  const c2 = mk(true);
  const many = await Promise.all([1, 2, 3].map(() => ensureTermTenant("w1", c2)));
  ok(many.join() === "ws-old,ws-old,ws-old" && await ensureTermTenant("w1", c2) === "ws-old", "여러 번, 동시에 불러도 같은 이름(이미 있음은 성공)");
  for (const n of ["AccessDeniedException", "NotFoundException", "TooManyRequestsException", "ConflictException"]) ok(await fails(n) === n, "연결 실패는 던진다: " + n);
  ws = { ses_tenant_name: null, ses_tenant_arn: null, send_provider: "resend" };
  const c3 = mk(false);
  ok(await ensureTermTenant("w1", c3) === "ws-w1" && c3.calls[0].n === "CreateTenantCommand" && c3.calls.some((c) => c.i.ResourceArn === TERM) && updates.at(-1)!.send_provider === "ses", "tenant 가 없으면 먼저 만들고 연결한 뒤 이름을 돌려준다");
  const c4 = mk(true);
  ok((await Promise.all([ensureTermTenant("w1", c4), ensureTermTenant("w1", c4)])).join() === "ws-w1,ws-w1", "tenant 가 없는 상태에서 동시에 불러 이미 있음이 와도 같은 이름");
  // 연결 단계에서만 실패: 이름은 저장됐지만 send_provider 는 ses 가 아니다. 다음 호출이 나머지를 마친다
  updates.length = 0; const c5 = mk(false), send5 = c5.send; let e5 = "";
  c5.send = async (c) => { if (c.input.ResourceArn === TERM) throw new Error("link down"); return send5(c); };
  try { await ensureTermTenant("w1", c5); } catch (e) { e5 = (e as Error).message; }
  ok(e5 === "link down" && updates.length === 1 && updates[0].ses_tenant_name === "ws-w1", "새 tenant 의 term 연결이 실패하면 던지고 send_provider 를 바꾸지 않는다");
  ws = { ...updates[0], send_provider: "resend" };
  const c6 = mk(true);
  ok(await ensureTermTenant("w1", c6) === "ws-w1" && c6.calls.filter((c) => c.n === "CreateTenantResourceAssociationCommand").length === 3 && updates.at(-1)!.send_provider === "ses", "이름만 저장된 tenant 는 설정 세트까지 다시 연결한다");
  ws = null; ok(await fails("x") === "workspace_not_found", "없는 워크스페이스는 workspace_not_found");
})();
