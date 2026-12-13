import "server-only";
import { SESv2Client, CreateTenantCommand, GetTenantCommand, PutTenantSuppressionAttributesCommand, CreateTenantResourceAssociationCommand, UpdateReputationEntityPolicyCommand } from "@aws-sdk/client-sesv2";
import { db, must } from "@/lib/db";

// 워크스페이스를 SES 로 켠다: tenant 생성 -> 차단 목록 -> 평판 정책 -> 설정 세트/공용 identity 연결 -> send_provider=ses.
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

const exists = (e: unknown) => {
  const n = (e as { name?: string })?.name ?? "";
  return n === "AlreadyExistsException" || n === "ConflictException";
};
const once = async (p: Promise<unknown>) => { try { return await p; } catch (e) { if (!exists(e)) throw e; return null; } };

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
  await db().from("workspaces").update({ ses_tenant_name: out.name, ses_tenant_id: out.id, ses_tenant_arn: out.arn }).eq("id", wsId);
  await ses.send(new PutTenantSuppressionAttributesCommand({ TenantName: name, SuppressedReasons: ["BOUNCE", "COMPLAINT"], SuppressionScope: "TENANT" } as never));
  const policy = process.env.SES_TENANT_REPUTATION_POLICY;
  if (!policy) throw new Error("ses_env_missing");
  await ses.send(new UpdateReputationEntityPolicyCommand({ ReputationEntityType: "RESOURCE", ReputationEntityReference: out.arn, ReputationEntityPolicy: policy }));
  const acct = out.arn.split(":")[4];
  const arns = [`arn:aws:ses:${region}:${acct}:configuration-set/${cfg}`];
  if (ident) arns.push(`arn:aws:ses:${region}:${acct}:identity/${ident}`);
  for (const ResourceArn of arns) await once(ses.send(new CreateTenantResourceAssociationCommand({ TenantName: name, ResourceArn })));
  must(await db().from("workspaces").update({ send_provider: "ses" }).eq("id", wsId).select("id"));
  return out;
}
