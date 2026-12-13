// SES tenant 켜기 모킹 시험(SDK 와 db 를 가짜로 바꿔 끼운다). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-ses-tenant.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
process.env.SES_REGION = "ap-northeast-2"; process.env.SES_CONFIGURATION_SET = "quiry-send";
process.env.SES_TENANT_REPUTATION_POLICY = "arn:aws:ses:ap-northeast-2:aws:reputation-policy/standard"; process.env.SES_SENDER_IDENTITY = "send-test.proofer.tech";
const updates: Record<string, unknown>[] = [];
const b: Record<string, unknown> = {};
b.update = (v: Record<string, unknown>) => { updates.push(v); return b; };
b.eq = () => b; b.select = () => Promise.resolve({ data: [{ id: "w1" }], error: null });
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
  ok(names.join() === "CreateTenant,PutTenantSuppressionAttributes,UpdateReputationEntityPolicy,CreateTenantResourceAssociation,CreateTenantResourceAssociation", "tenant 생성 -> 차단 -> 평판 정책 -> 설정 세트 -> identity 순서");
  const sup = a.calls[1].i; ok(sup.SuppressionScope === "TENANT" && (sup.SuppressedReasons as string[]).join() === "BOUNCE,COMPLAINT", "차단 목록 TENANT, BOUNCE+COMPLAINT");
  ok(a.calls[2].i.ReputationEntityPolicy === process.env.SES_TENANT_REPUTATION_POLICY && a.calls[2].i.ReputationEntityReference === T.TenantArn, "평판 정책을 tenant ARN 에 명시");
  ok(String(a.calls[3].i.ResourceArn).endsWith("configuration-set/quiry-send") && String(a.calls[4].i.ResourceArn).endsWith("identity/send-test.proofer.tech"), "설정 세트와 공용 identity 연결");
  ok(updates[0].ses_tenant_arn === T.TenantArn && updates[0].ses_tenant_id === T.TenantId && updates[0].ses_tenant_name === T.TenantName && updates[1].send_provider === "ses", "ARN 과 ID 저장(조립 없음), send_provider=ses");
  updates.length = 0;
  const bb = mk(true);
  const r2 = await enableSes("w1", bb);
  ok(JSON.stringify(r1) === JSON.stringify(r2) && bb.calls.some((c) => c.n === "GetTenantCommand") && updates[0].ses_tenant_arn === T.TenantArn, "이미 있음 응답이어도 같은 결과(GetTenant 로 수렴)");
  let err = ""; try { await enableSes("w1", { send: async () => { throw Object.assign(new Error("boom"), { name: "AccessDenied" }); } }); } catch (e) { err = (e as Error).message; }
  ok(err === "boom", "이미 있음이 아닌 오류는 그대로 올린다");
})();
