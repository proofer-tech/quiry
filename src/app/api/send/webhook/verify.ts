import { createHmac, timingSafeEqual } from "node:crypto";

// Resend 웹훅(Svix 서명) 확인과 답장 본문 정리. 시험이 DB 없이 부를 수 있게 라우트와 따로 둔다.
export function verify(secret: string, id: string, ts: string, sig: string, body: string, now = Date.now()) {
  if (!secret || !id || !ts || !sig) return false;
  if (Math.abs(now / 1000 - Number(ts)) > 300) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const want = createHmac("sha256", key).update(`${id}.${ts}.${body}`).digest();
  return sig.split(" ").some((part) => {
    const [v, b64] = part.split(",");
    if (v !== "v1" || !b64) return false;
    const got = Buffer.from(b64, "base64");
    return got.length === want.length && timingSafeEqual(got, want);
  });
}

// 답장 본문에서 인용한 앞선 메일을 뺀다
export const unquote = (text: string) => text.split(/\r?\n/).filter((l) => !l.startsWith(">")).join("\n").split(/\n(?:On .+ wrote:|-{2,}\s*Original Message|20\d\d.+\uC791\uC131:)/)[0].trim();

