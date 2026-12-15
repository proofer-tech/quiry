import "server-only";
import { headers } from "next/headers";

// 동의 증빙: 요청의 접속 IP 와 User-Agent. 동의가 들어오는 모든 길이 cmd_consent 에 넘기는 meta 에 이 값을 합친다.
// by=operator 는 운영자가 콘솔에서 대신 입력했다는 표지다(ip 와 ua 는 운영자의 것). 요청 밖(테스트, 배치)에서는 빈 값이다.
export async function consentEvidence(by?: "operator"): Promise<Record<string, string>> {
  const o: Record<string, string> = {};
  try {
    const h = await headers();
    const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "";
    const ua = (h.get("user-agent") ?? "").slice(0, 500);
    if (ip) o.ip = ip.slice(0, 64);
    if (ua) o.ua = ua;
  } catch { /* 요청 밖 */ }
  if (by) o.by = by;
  return o;
}
