import "server-only";
import { SESv2Client, CreateTenantCommand, GetTenantCommand, PutTenantSuppressionAttributesCommand, CreateTenantResourceAssociationCommand, UpdateReputationEntityPolicyCommand } from "@aws-sdk/client-sesv2";
import { db, must } from "@/lib/db";
import { MAIL_DOMAIN } from "@/lib/mail-addr";

// 워크스페이스를 SES 로 켠다: tenant 생성 -> 차단 목록 -> 평판 정책 -> 설정 세트/공용 identity/term.quiry.me 연결 -> send_provider=ses.
// 어느 단계든 이미 있으면 같은 결과로 수렴하므로 실패 뒤 다시 불러도 안전하다.
export type SesApi = { send: (c: unknown) => Promise<unknown> };
let client: SesApi | null = null;
export async function defaultClient(): Promise<SesApi> {
  if (client) return client;
  const { awsCredentialsProvider } = await import("@vercel/oidc-aws-credentials-provider");
  // ponytail: Vercel OIDC 는 배포 환경에서만 역할을 준다. 로컬 시험은 api 를 주입한다
  client = new SESv2Client({ region: process.env.SES_REGION, credentials: awsCredentialsProvider({ roleArn: process.env.SES_ROLE_ARN! }) }) as unknown as SesApi;
  return client;
}

// 이미 있다는 응답만 성공으로 본다. ConflictException 은 "이미 있음"이 아니라서 던진다.
const exists = (e: unknown) => (e as { name?: string })?.name === "AlreadyExistsException";
const once = async (p: Promise<unknown>) => { try { return await p; } catch (e) { if (!exists(e)) throw e; return null; } };

const identityArn = (tenantArn: string, domain: string) => {
  const region = process.env.SES_REGION;
  if (!region) throw new Error("ses_env_missing");
  return `arn:aws:ses:${region}:${tenantArn.split(":")[4]}:identity/${domain}`;
};
const link = (ses: SesApi, TenantName: string, ResourceArn: string) => once(ses.send(new CreateTenantResourceAssociationCommand({ TenantName, ResourceArn })));

export const tenantNameFor = (wsId: string) => `ws-${wsId}`;

export async function enableSes(wsId: string, api?: SesApi): Promise<{ name: string; id: string; arn: string }> {
  const ses = api ?? (await defaultClient());
  const name = tenantNameFor(wsId);
  const cfg = process.env.SES_CONFIGURATION_SET, ident = process.env.SES_SENDER_IDENTITY, region = process.env.SES_REGION;
  if (!cfg || !region) throw new Error("ses_env_missing");
  let t = (await once(ses.send(new CreateTenantCommand({ TenantName: name })))) as { TenantArn?: string; TenantId?: string } | null;
  if (!t) t = ((await ses.send(new GetTenantCommand({ TenantName: name }))) as { Tenant?: { TenantArn?: string; TenantId?: string } }).Tenant ?? {};
  if (!t.TenantArn || !t.TenantId) throw new Error("ses_tenant_incomplete");
  const out = { name, id: t.TenantId, arn: t.TenantArn };
  must(await db().from("workspaces").update({ ses_tenant_name: out.name, ses_tenant_id: out.id, ses_tenant_arn: out.arn }).eq("id", wsId).select("id"));
  await ses.send(new PutTenantSuppressionAttributesCommand({ TenantName: name, SuppressedReasons: ["BOUNCE", "COMPLAINT"], SuppressionScope: "TENANT" } as never));
  const policy = process.env.SES_TENANT_REPUTATION_POLICY;
  if (!policy) throw new Error("ses_env_missing");
  await ses.send(new UpdateReputationEntityPolicyCommand({ ReputationEntityType: "RESOURCE", ReputationEntityReference: out.arn, ReputationEntityPolicy: policy }));
  const arns = [`arn:aws:ses:${region}:${out.arn.split(":")[4]}:configuration-set/${cfg}`];
  if (ident) arns.push(identityArn(out.arn, ident));
  arns.push(identityArn(out.arn, MAIL_DOMAIN.term));
  for (const arn of arns) await link(ses, name, arn);
  must(await db().from("workspaces").update({ send_provider: "ses" }).eq("id", wsId).select("id"));
  return out;
}

// noreply@term.quiry.me 로 보내기 전에 부른다. 고객사 tenant 에 term.quiry.me 를 연결하고 보낼 때 쓸 tenant 이름을 돌려준다.
// enableSes 는 이름을 먼저 저장하고 send_provider=ses 를 맨 끝에 저장한다. 이름만 있고 끝나지 않은 tenant 는 enableSes 를 다시 불러 마저 켠다.
// ponytail: 부를 때마다 SES 를 한 번 호출한다. 발송 묶음마다 한 번이면 충분하고, 잦아지면 연결 시각을 열로 저장한다
export async function ensureTermTenant(wsId: string, api?: SesApi): Promise<string> {
  const w = must(await db().from("workspaces").select("ses_tenant_name,ses_tenant_arn,send_provider").eq("id", wsId).maybeSingle()) as { ses_tenant_name: string | null; ses_tenant_arn: string | null; send_provider: string | null } | null;
  if (!w) throw new Error("workspace_not_found");
  const ses = api ?? (await defaultClient());
  if (!w.ses_tenant_name || !w.ses_tenant_arn || w.send_provider !== "ses") return (await enableSes(wsId, ses)).name;
  await link(ses, w.ses_tenant_name, identityArn(w.ses_tenant_arn, MAIL_DOMAIN.term));
  return w.ses_tenant_name;
}
