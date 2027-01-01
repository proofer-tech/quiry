import "server-only";
import { randomBytes } from "node:crypto";
import { resolveTxt } from "node:dns/promises";
import { loadPlanTable } from "./plan-load";
import { planLimit } from "./plan-table";
import { CreateEmailIdentityCommand, PutEmailIdentityMailFromAttributesCommand, GetEmailIdentityCommand, DeleteEmailIdentityCommand, CreateTenantResourceAssociationCommand, DeleteTenantResourceAssociationCommand } from "@aws-sdk/client-sesv2";
import { db, must, rpc } from "@/lib/db";
import { MAIL_DOMAIN } from "@/lib/mail-addr";
import { enableSes, defaultClient, type SesApi } from "@/lib/ses-tenant";

// 고객사 도메인 인증: 추가(identity 생성 -> MAIL FROM -> tenant 연결 -> DNS 레코드 저장), 확인(상태 갱신과 센드 정지-재개), 삭제.
// 어느 단계든 이미 있으면 같은 결과로 수렴하므로 실패 뒤 다시 불러도 안전하다.
export type DnsRecord = { type: "CNAME" | "MX" | "TXT"; name: string; value: string; priority?: number; purpose: "dkim" | "mail_from" | "spf" | "dmarc" | "ownership"; required: boolean };
export type DomainRow = { id: string; workspace_id: string; domain: string; status: "pending" | "verified" | "failed"; dkim_status: string | null; mail_from_status: string | null; dns_records: DnsRecord[]; verified_at: string | null; checked_at: string | null; ownership_key?: string | null; txt_status?: string | null; txt_verified_at?: string | null };
export const PAUSE_REASON = "domain_unverified";
type Actor = Record<string, unknown>;

const named = (e: unknown, ...ns: string[]) => ns.includes((e as { name?: string })?.name ?? "");
const once = async (p: Promise<unknown>) => { try { await p; } catch (e) { if (!named(e, "AlreadyExistsException", "ConflictException")) throw e; } };
const gone = async (p: Promise<unknown>) => { try { await p; } catch (e) { if (!named(e, "NotFoundException", "ConflictException")) throw e; } };

// 시스템 메일이 쓰는 SES identity. 고객 행을 지울 때 SES 에서는 지우지 않는다(행은 지워도 된다). 등록은 막지 않는다: 소유는 TXT 와 DKIM 이 증명한다.
function systemIdentity(d: string): boolean {
  const env = ["MAIL_FROM", "SEND_MAIL_FROM", "ACCOUNT_MAIL_FROM", "SES_FROM_DOMAIN"].map((k) => (process.env[k] ?? "").trim().toLowerCase().replace(/^.*@/, "").replace(/[>\s]+$/, "")).filter(Boolean);
  return [...Object.values(MAIL_DOMAIN), "send-test.proofer.tech", "no-reply.proofer.tech", ...env].some((r) => d === r || d.endsWith("." + r));
}
// 고객사 tenant 는 모두 term.quiry.me 로 약관 메일을 보낸다(ses-tenant.ts). 도메인 행이 없어져도 이 연결은 끊지 않는다.
const unlink = async (ses: SesApi, TenantName: string, tenantArn: string, region: string, domain: string) => {
  if (domain !== MAIL_DOMAIN.term) await gone(ses.send(new DeleteTenantResourceAssociationCommand({ TenantName, ResourceArn: arnOf(tenantArn, region, domain) })));
};

export function normalizeDomain(raw: string): string {
  const d = raw.trim().toLowerCase().replace(/\.$/, "");
  if (!/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(d)) throw new Error("domain_invalid");
  return d;
}

// 소유 확인 키: 워크스페이스와 도메인 쌍마다 따로 만든다(행마다 하나). 128비트 이상 난수, 서버에서만 만든다.
export const newOwnershipKey = () => randomBytes(24).toString("hex");

export function dnsRecords(domain: string, tokens: string[], ownershipKey?: string | null): DnsRecord[] {
  const mf = `mail.${domain}`;
  return [
    ...tokens.map((t): DnsRecord => ({ type: "CNAME", name: `${t}._domainkey.${domain}`, value: `${t}.dkim.amazonses.com`, purpose: "dkim", required: true })),
    { type: "MX", name: mf, value: "feedback-smtp.ap-northeast-2.amazonses.com", priority: 10, purpose: "mail_from", required: false },
    { type: "TXT", name: mf, value: "v=spf1 include:amazonses.com ~all", purpose: "spf", required: false },
    { type: "TXT", name: `_dmarc.${domain}`, value: "v=DMARC1; p=none;", purpose: "dmarc", required: false },
    ...(ownershipKey ? [{ type: "TXT" as const, name: `_quiry.${domain}`, value: `quiry-verify=${ownershipKey}`, purpose: "ownership" as const, required: true }] : []),
  ];
}

const emit = (wsId: string, type: string, id: string, actor: Actor, payload: Record<string, unknown>) =>
  rpc("emit_event", { p_ws: wsId, p_type: type, p_agg_type: "send_domain", p_agg_id: id, p_actor: actor, p_payload: { ...payload, visibility: "internal" } });

const arnOf = (tenantArn: string, region: string, domain: string) => `arn:aws:ses:${region}:${tenantArn.split(":")[4]}:identity/${domain}`;
async function tenantOf(wsId: string, ses: SesApi) {
  let w = must(await db().from("workspaces").select("ses_tenant_name,ses_tenant_arn").eq("id", wsId).maybeSingle()) as { ses_tenant_name: string | null; ses_tenant_arn: string | null } | null;
  if (!w) throw new Error("workspace_not_found");
  if (!w.ses_tenant_name || !w.ses_tenant_arn) {
    const t = await enableSes(wsId, ses);
    w = { ses_tenant_name: t.name, ses_tenant_arn: t.arn };
  }
  return { name: w.ses_tenant_name!, arn: w.ses_tenant_arn! };
}

type Identity = { DkimAttributes?: { Status?: string; Tokens?: string[] }; MailFromAttributes?: { MailFromDomain?: string; MailFromDomainStatus?: string } };

// 소유 확인 TXT 조회. 시험은 가짜를 주입한다. 조회 실패(없음, 시간 초과)는 빈 목록이라 pending 으로 남는다.
export type TxtLookup = (name: string) => Promise<string[]>;
const dnsTxt: TxtLookup = async (name) => { try { return (await resolveTxt(name)).map((p) => p.join("")); } catch { return []; } };

// 등록은 DB 행과 키만 만든다. TXT 로 소유가 확인되기 전에는 SES 를 부르지 않는다(DKIM 안내는 확인 뒤 checkDomain 이 채운다).
// 같은 도메인을 여러 워크스페이스가 pending 으로 가질 수 있고, verified 는 하나뿐이다.
export async function addDomain(wsId: string, raw: string, actor: Actor = { type: "system" }, _api?: SesApi): Promise<DomainRow> {
  const domain = normalizeDomain(raw);
  const rows = must(await db().from("send_mail_domains").select("*").eq("domain", domain)) as DomainRow[];
  let row = rows.find((r) => r.workspace_id === wsId) ?? null;
  if (rows.some((r) => r.workspace_id !== wsId && r.status === "verified")) throw new Error("domain_taken");
  if (!row) {
    // 한도(plans.send_domain_limit, Free 는 1개)는 화면에서도 안내하지만 여기서 막는다. DB 트리거 send_domains_limit 가 마지막 방어선이다.
    await loadPlanTable();
    const w = must(await db().from("workspaces").select("plan,plan_override").eq("id", wsId).maybeSingle()) as { plan?: string; plan_override?: unknown } | null;
    if (!w) throw new Error("workspace_not_found");
    const lim = planLimit(w, "send_domain_limit");
    if (lim !== null && (must(await db().from("send_mail_domains").select("id").eq("workspace_id", wsId)) as unknown[]).length >= lim) throw new Error("domain_limit");
    const ins = await db().from("send_mail_domains").insert({ workspace_id: wsId, domain, ownership_key: newOwnershipKey(), txt_status: "pending" }).select("*").maybeSingle();
    if (ins.error) { if (ins.error.code === "23505") throw new Error("domain_taken"); throw new Error(ins.error.message); }
    row = ins.data as DomainRow;
    row = must(await db().from("send_mail_domains").update({ dns_records: dnsRecords(domain, [], row.ownership_key) }).eq("id", row.id).select("*").maybeSingle()) as DomainRow;
    await emit(wsId, "send.domain_added", row.id, actor, { domain });
    return row;
  }
  if (!row.ownership_key) {
    const key = newOwnershipKey();
    row = must(await db().from("send_mail_domains").update({ ownership_key: key, txt_status: "pending", dns_records: dnsRecords(domain, [], key) }).eq("id", row.id).select("*").maybeSingle()) as DomainRow;
  }
  return row;
}

async function resumeIfClear(wsId: string) {
  const bad = must(await db().from("send_mail_domains").select("id").eq("workspace_id", wsId).eq("status", "failed")) as unknown[];
  if (bad.length) return;
  must(await db().from("workspaces").update({ send_paused: false, send_pause_reason: null, send_pause_at: null }).eq("id", wsId).eq("send_pause_reason", PAUSE_REASON).select("id"));
}

// 다른 워크스페이스가 pending 이나 failed 로 잡아 둔 같은 도메인을 정리한다(선점 이전). 연결된 보내는 사람과 사이트 연결도 함께 지운다.
async function evictOthers(wsId: string, domain: string, ses: SesApi, region: string) {
  const others = must(await db().from("send_mail_domains").select("*").eq("domain", domain).neq("workspace_id", wsId)) as DomainRow[];
  for (const o of others) {
    const w = must(await db().from("workspaces").select("ses_tenant_name,ses_tenant_arn").eq("id", o.workspace_id).maybeSingle()) as { ses_tenant_name: string | null; ses_tenant_arn: string | null } | null;
    if (o.txt_status === "success" && w?.ses_tenant_name && w.ses_tenant_arn) await unlink(ses, w.ses_tenant_name, w.ses_tenant_arn, region, domain);
    must(await db().from("send_senders").delete().eq("workspace_id", o.workspace_id).eq("domain_id", o.id).select("id")); // send_sender_sites 는 FK cascade
    must(await db().from("workspaces").update({ send_domain_id: null, send_from_local: null }).eq("id", o.workspace_id).eq("send_domain_id", o.id).select("id"));
    must(await db().from("send_mail_domains").delete().eq("id", o.id).select("id"));
    await emit(o.workspace_id, "send.domain_removed", o.id, { type: "system", via: "transfer" }, { domain, reason: "transferred" });
  }
}

// verified 는 TXT 와 DKIM 이 모두 통과해야 한다. TXT 가 확인되기 전에는 SES 를 한 번도 부르지 않는다.
// 이미 SES 에 있던 identity 는 만들지도 바꾸지도 않고 상태만 읽는다. 백필된 verified 행(txt_status success)은 TXT 를 다시 보지 않는다.
export async function checkDomain(wsId: string, domain: string, actor: Actor = { type: "system" }, api?: SesApi, txt: TxtLookup = dnsTxt): Promise<DomainRow> {
  let row = must(await db().from("send_mail_domains").select("*").eq("workspace_id", wsId).eq("domain", domain).maybeSingle()) as DomainRow | null;
  if (!row) throw new Error("domain_not_found");
  const now = new Date().toISOString();
  if (row.txt_status !== "success") {
    if (!row.ownership_key || !(await txt(`_quiry.${domain}`)).includes(`quiry-verify=${row.ownership_key}`)) {
      return must(await db().from("send_mail_domains").update({ checked_at: now }).eq("id", row.id).select("*").maybeSingle()) as DomainRow;
    }
    const taken = must(await db().from("send_mail_domains").select("id").eq("domain", domain).eq("status", "verified").neq("workspace_id", wsId)) as unknown[];
    if (taken.length) throw new Error("domain_taken");
    const region0 = process.env.SES_REGION;
    if (!region0) throw new Error("ses_env_missing");
    await evictOthers(wsId, domain, api ?? (await defaultClient()), region0);
    row = must(await db().from("send_mail_domains").update({ txt_status: "success", txt_verified_at: now }).eq("id", row.id).select("*").maybeSingle()) as DomainRow;
  }
  const region = process.env.SES_REGION, cfg = process.env.SES_CONFIGURATION_SET;
  if (!region || !cfg) throw new Error("ses_env_missing");
  const ses = api ?? (await defaultClient());
  const t = await tenantOf(wsId, ses);
  let id: Identity | null = null;
  try { id = (await ses.send(new GetEmailIdentityCommand({ EmailIdentity: domain }))) as Identity; } catch (e) { if (!named(e, "NotFoundException")) throw e; }
  if (!id) {
    await once(ses.send(new CreateEmailIdentityCommand({ EmailIdentity: domain, ConfigurationSetName: cfg, DkimSigningAttributes: { NextSigningKeyLength: "RSA_2048_BIT" } })));
    await ses.send(new PutEmailIdentityMailFromAttributesCommand({ EmailIdentity: domain, MailFromDomain: `mail.${domain}`, BehaviorOnMxFailure: "USE_DEFAULT_VALUE" }));
  }
  await once(ses.send(new CreateTenantResourceAssociationCommand({ TenantName: t.name, ResourceArn: arnOf(t.arn, region, domain) })));
  // SES 에는 MAIL FROM 즉시 확인 API 가 없어 다시 저장해야 확인이 새로 시작된다. 우리가 정한 mail.<도메인> 일 때만 다시 저장하고 cron 은 재시작하지 않는다.
  if (id && id.MailFromAttributes?.MailFromDomain === `mail.${domain}` && row.mail_from_status !== "success" && actor.via !== "cron") {
    try { await ses.send(new PutEmailIdentityMailFromAttributesCommand({ EmailIdentity: domain, MailFromDomain: `mail.${domain}`, BehaviorOnMxFailure: "USE_DEFAULT_VALUE" })); } catch (e) { console.error("[send-domains] mail_from restart", domain, (e as Error).message); }
  }
  id = (await ses.send(new GetEmailIdentityCommand({ EmailIdentity: domain }))) as Identity;
  // TEMPORARY_FAILURE 는 SES 쪽 일시 오류라 이전 값을 유지한다.
  const pick = (s: string | undefined, prev: string | null) => (!s || s === "TEMPORARY_FAILURE" ? prev : s.toLowerCase());
  const dkim = pick(id.DkimAttributes?.Status, row.dkim_status), mf = pick(id.MailFromAttributes?.MailFromDomainStatus, row.mail_from_status);
  // TXT 는 위에서 통과했고 DKIM 만 남았다. mail_from_status 는 저장만 하고 판정에 쓰지 않는다.
  const status: DomainRow["status"] = dkim === "success" ? "verified" : dkim === "failed" ? "failed" : "pending";
  const patch: Record<string, unknown> = { dkim_status: dkim, mail_from_status: mf, status, checked_at: now, dns_records: dnsRecords(domain, id.DkimAttributes?.Tokens ?? [], row.ownership_key) };
  if (status === "verified" && row.status !== "verified") patch.verified_at = now;
  const out = must(await db().from("send_mail_domains").update(patch).eq("id", row.id).select("*").maybeSingle()) as DomainRow;
  if (status !== row.status) {
    if (status === "verified") { await emit(wsId, "send.domain_verified", row.id, actor, { domain }); await resumeIfClear(wsId); }
    if (status === "failed") await emit(wsId, "send.domain_failed", row.id, actor, { domain, dkim_status: dkim, mail_from_status: mf });
    if (row.status === "verified" && status !== "verified") {
      // 이미 다른 사유로 멈춘 워크스페이스는 사유를 덮어쓰지 않는다.
      must(await db().from("workspaces").update({ send_paused: true, send_pause_reason: PAUSE_REASON, send_pause_at: now }).eq("id", wsId).eq("send_paused", false).select("id"));
    }
  }
  return out;
}

export async function removeDomain(wsId: string, domain: string, actor: Actor = { type: "system" }, api?: SesApi): Promise<void> {
  const row = must(await db().from("send_mail_domains").select("*").eq("workspace_id", wsId).eq("domain", domain).maybeSingle()) as DomainRow | null;
  if (!row) return;
  // SES 는 TXT 로 소유를 확인한 행만 만졌으므로 그 행만 정리한다. 시스템 메일 identity 는 행을 지워도 SES 에서는 지우지 않는다.
  if (row.txt_status === "success") {
    const region = process.env.SES_REGION;
    if (!region) throw new Error("ses_env_missing");
    const ses = api ?? (await defaultClient());
    const w = must(await db().from("workspaces").select("ses_tenant_name,ses_tenant_arn").eq("id", wsId).maybeSingle()) as { ses_tenant_name: string | null; ses_tenant_arn: string | null } | null;
    if (w?.ses_tenant_name && w.ses_tenant_arn) await unlink(ses, w.ses_tenant_name, w.ses_tenant_arn, region, domain);
    if (!systemIdentity(domain)) await gone(ses.send(new DeleteEmailIdentityCommand({ EmailIdentity: domain })));
  }
  must(await db().from("workspaces").update({ send_domain_id: null, send_from_local: null }).eq("id", wsId).eq("send_domain_id", row.id).select("id"));
  must(await db().from("send_mail_domains").delete().eq("id", row.id).select("id"));
  await emit(wsId, "send.domain_removed", row.id, actor, { domain });
  if (row.status === "failed") await resumeIfClear(wsId);
}

export async function listDomains(wsId: string): Promise<DomainRow[]> {
  return must(await db().from("send_mail_domains").select("*").eq("workspace_id", wsId).order("created_at", { ascending: true })) as DomainRow[];
}

// 크론이 10분마다 부른다. pending 은 만든 지 72시간까지 매번, verified 는 마지막 확인 뒤 23시간이 지났을 때(하루 한 번), failed 는 건드리지 않는다(사람이 확인을 누른다).
// ponytail: 도메인이 수백 개를 넘으면 한 번에 다 돌지 못한다. 그때 건수 상한과 오래된 순 정렬을 둔다.
export async function checkDue(api?: SesApi, now = Date.now(), txt?: TxtLookup): Promise<{ checked: number; failed: number }> {
  const since = new Date(now - 72 * 3600_000).toISOString(), stale = new Date(now - 23 * 3600_000).toISOString();
  const pending = must(await db().from("send_mail_domains").select("workspace_id,domain").eq("status", "pending").gte("created_at", since)) as { workspace_id: string; domain: string }[];
  const verified = must(await db().from("send_mail_domains").select("workspace_id,domain,checked_at").eq("status", "verified")) as { workspace_id: string; domain: string; checked_at: string | null }[];
  const due = [...pending, ...verified.filter((r) => !r.checked_at || r.checked_at < stale)];
  let failed = 0;
  for (const r of due) {
    try { await checkDomain(r.workspace_id, r.domain, { type: "system", via: "cron" }, api, txt); } catch (e) { failed++; console.error("[send-domains] check", r.domain, (e as Error).message); }
  }
  return { checked: due.length - failed, failed };
}

// 콘솔 API 와 MCP 가 같이 쓰는 오류 번역. 알려진 코드는 4xx, 그 밖은 다시 던진다.
const CODES: Record<string, number> = { domain_invalid: 400, domain_taken: 409, domain_limit: 403, domain_not_found: 404, workspace_not_found: 404 };
export const domainErrorStatus = (e: unknown): { code: string; status: number } | null => {
  const m = (e as Error)?.message;
  return m && m in CODES ? { code: m, status: CODES[m] } : null;
};
