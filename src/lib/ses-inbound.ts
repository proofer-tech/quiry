import { simpleParser } from "mailparser";

// SES 수신 메일 원문을 S3 에서 읽어 본문 텍스트로 푼다. 시험이 S3 없이 바꿔 끼울 수 있게 라우트와 따로 둔다.
let s3: { send: (c: unknown) => Promise<{ Body?: { transformToByteArray(): Promise<Uint8Array> } }> } | undefined;
export async function readRaw(bucket: string, key: string): Promise<Buffer> {
  if (!s3) {
    const { S3Client } = await import("@aws-sdk/client-s3");
    const { awsCredentialsProvider } = await import("@vercel/oidc-aws-credentials-provider");
    s3 = new S3Client({ region: process.env.SES_REGION, credentials: awsCredentialsProvider({ roleArn: process.env.SES_ROLE_ARN! }) }) as unknown as typeof s3;
  }
  const { GetObjectCommand } = await import("@aws-sdk/client-s3");
  const r = await s3!.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  return Buffer.from(await r.Body!.transformToByteArray());
}
export async function mailText(raw: Buffer): Promise<string> {
  const m = await simpleParser(raw);
  return m.text ?? (typeof m.html === "string" ? m.html.replace(/<[^>]+>/g, " ") : "");
}
