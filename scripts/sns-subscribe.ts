// SNS 구독 등록: quiry-send-events 토픽에 /api/send/ses-webhook 주소를 한 번만 등록한다(멱등).
// 실행(배포 뒤 사람이): PUBLIC_BASE_URL=https://<배포 주소> SES_EVENTS_TOPIC_ARN=<토픽 ARN> SES_REGION=ap-northeast-2 \
//   [AWS_PROFILE=<로컬 프로필>] npx -y tsx scripts/sns-subscribe.ts
// 인증: VERCEL_OIDC_TOKEN 과 SES_ROLE_ARN 이 있으면 OIDC 역할, 없으면 로컬 AWS 프로필(기본 자격 증명 체인).
import { SNSClient, ListSubscriptionsByTopicCommand, SubscribeCommand } from "@aws-sdk/client-sns";

export const WEBHOOK_PATH = "/api/send/ses-webhook";

type Send = (c: unknown) => Promise<any>;

export async function subscribe(send: Send, topicArn: string, endpoint: string): Promise<"exists" | "subscribed"> {
  let token: string | undefined;
  do {
    const r = await send(new ListSubscriptionsByTopicCommand({ TopicArn: topicArn, NextToken: token }));
    if ((r.Subscriptions ?? []).some((s: any) => s.Endpoint === endpoint)) return "exists";
    token = r.NextToken;
  } while (token);
  await send(new SubscribeCommand({ TopicArn: topicArn, Protocol: "https", Endpoint: endpoint, ReturnSubscriptionArn: true }));
  return "subscribed";
}

async function main() {
  const { SES_EVENTS_TOPIC_ARN: topic, SES_REGION: region, PUBLIC_BASE_URL: base, SES_ROLE_ARN: role } = process.env;
  if (!topic || !region || !base) throw new Error("SES_EVENTS_TOPIC_ARN, SES_REGION, PUBLIC_BASE_URL 이 필요합니다");
  const endpoint = new URL(WEBHOOK_PATH, base).toString();
  let credentials;
  if (process.env.VERCEL_OIDC_TOKEN && role) {
    const { awsCredentialsProvider } = await import("@vercel/oidc-aws-credentials-provider");
    credentials = awsCredentialsProvider({ roleArn: role });
  }
  const client = new SNSClient({ region, credentials });
  console.log(await subscribe((c) => client.send(c as any), topic, endpoint), endpoint);
}

if (process.argv[1]?.endsWith("/sns-subscribe.ts")) main().catch((e) => { console.error(e.message); process.exit(1); });
