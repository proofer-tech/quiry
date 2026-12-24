import "server-only";
import { resolveTxt } from "node:dns/promises";
import type { Rec } from "@/lib/send-domain-dns";

// Domain Connect 감지: `_domainconnect.<도메인>` TXT 가 가리키는 호스트의 /v2/<도메인>/settings 를 읽는다.
// 템플릿이 DNS 업체에 등록되기 전에는 적용 URL 을 내지 않는다(DOMAIN_CONNECT_TEMPLATE_READY=1 일 때만). docs/domain-connect.md
// 템플릿 둘: send-verify 는 소유 확인 TXT 한 줄(TXT 확인 전, DKIM 값이 아직 없을 때), send-dkim 은 TXT 와 DKIM 세 줄과 DMARC.
export const PROVIDER_ID = "quiry.me", SERVICE_ID = "send-dkim", VERIFY_SERVICE_ID = "send-verify";
// 서버가 고객이 정한 호스트로 요청을 보내므로(SSRF) 티켓이 정한 업체 도메인만 허용한다.
const ALLOWED = ["cloudflare.com", "vercel.com", "godaddy.com", "ionos.com"];
const allowed = (h: string) => ALLOWED.some((a) => h === a || h.endsWith("." + a));
export type Dc = { supported: boolean; provider?: string; url?: string | null };
export type DcDeps = { txt: (name: string) => Promise<string[]>; json: (url: string) => Promise<unknown> };

const real: DcDeps = {
  txt: async (n) => (await resolveTxt(n)).map((c) => c.join("")),
  json: async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(4000), redirect: "error" }); if (!r.ok) throw new Error("http_" + r.status); return r.json(); },
};

// 지원 여부와 적용 URL. 조회가 실패하면 미지원으로 보고 복사 흐름만 남긴다.
// ponytail: 입력한 도메인 그대로만 조회한다. 하위 도메인이면 상위 도메인 조회를 더한다.
export async function detect(domain: string, records: Rec[], redirect: string, d: DcDeps = real, ready = process.env.DOMAIN_CONNECT_TEMPLATE_READY === "1"): Promise<Dc> {
  try {
    const host = (await d.txt(`_domainconnect.${domain}`)).map((s) => s.trim().toLowerCase()).find((s) => /^[a-z0-9.-]+\.[a-z]{2,}(\/[a-z0-9._/-]*)?$/.test(s) && allowed(s.split("/")[0]));
    if (!host) return { supported: false };
    const s = (await d.json(`https://${host}/v2/${domain}/settings`)) as { providerName?: string; urlSyncUX?: string };
    if (!s?.urlSyncUX || !/^https:\/\//.test(s.urlSyncUX)) return { supported: false };
    const p = s.providerName ?? host;
    if (!ready) return { supported: true, provider: p, url: null };
    // 두 템플릿 모두 %verify% 를 쓰므로 소유 확인 TXT 가 없는 행(키 없는 옛 행)은 URL 을 내지 않는다.
    const own = records.find((r) => r.purpose === "ownership");
    if (!own) return { supported: true, provider: p, url: null };
    const q = new URLSearchParams({ domain, verify: own.value.replace(/^quiry-verify=/, "") });
    const dkim = records.filter((r) => r.purpose === "dkim");
    dkim.forEach((r, i) => q.set(`dkim${i + 1}`, r.name.split("._domainkey.")[0]));
    q.set("redirect_uri", redirect);
    return { supported: true, provider: p, url: `${s.urlSyncUX.replace(/\/$/, "")}/v2/domainTemplates/providers/${PROVIDER_ID}/services/${dkim.length ? SERVICE_ID : VERIFY_SERVICE_ID}/apply?${q}` };
  } catch { return { supported: false }; }
}
