// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-domain-connect.cts
const ok = (c: boolean, m: string) => { if (!c) { console.error("FAIL", m); process.exit(1); } console.log("PASS", m); };
const { detect } = require("../src/lib/domain-connect");
const own = { type: "TXT", name: "_quiry.x.com", value: "quiry-verify=key123", purpose: "ownership", required: true };
const recs = [...["a1", "b2", "c3"].map((t) => ({ type: "CNAME", name: `${t}._domainkey.x.com`, value: `${t}.dkim.amazonses.com`, purpose: "dkim", required: true })), own];
const good = { txt: async () => ["api.cloudflare.com/client/v4/dns/domainconnect"], json: async (u: string) => { ok(u === "https://api.cloudflare.com/client/v4/dns/domainconnect/v2/x.com/settings", "settings 주소"); return { providerName: "Cloudflare", urlSyncUX: "https://dash.cloudflare.com/domainconnect" }; } };
(async () => {
  const a = await detect("x.com", recs, "https://quiry.me/back", good, true);
  ok(a.supported && a.provider === "Cloudflare" && a.url.startsWith("https://dash.cloudflare.com/domainconnect/v2/domainTemplates/providers/quiry.me/services/send-dkim/apply?") && a.url.includes("dkim3=c3") && a.url.includes("domain=x.com") && a.url.includes("verify=key123"), "지원이면 적용 URL(DKIM 과 소유 확인 TXT 값)");
  const v = await detect("x.com", [own], "r", good, true);
  ok(v.url.includes("/services/send-verify/apply?") && v.url.includes("verify=key123") && !v.url.includes("dkim1"), "TXT 확인 전(DKIM 없음)이면 send-verify 템플릿 URL");
  ok((await detect("x.com", recs.filter((r) => r.purpose === "dkim"), "r", good, true)).url === null, "소유 확인 TXT 가 없으면 URL 없음");
  const b = await detect("x.com", recs, "r", good, false);
  ok(b.supported && b.url === null, "템플릿 미등록이면 URL 없음");
  ok(!(await detect("x.com", recs, "r", { txt: async () => [], json: good.json }, true)).supported, "TXT 없으면 미지원");
  ok(!(await detect("x.com", recs, "r", { txt: async () => ["evil.example.net/x"], json: good.json }, true)).supported, "허용 목록 밖 호스트는 미지원");
  ok(!(await detect("x.com", recs, "r", { txt: async () => ["v=spf1"], json: good.json }, true)).supported, "호스트 모양이 아닌 TXT 는 미지원");
  ok(!(await detect("x.com", recs, "r", { txt: async () => { throw new Error("ENOTFOUND"); }, json: good.json }, true)).supported, "조회 실패는 미지원");
  ok(!(await detect("x.com", recs, "r", { txt: good.txt, json: async () => { throw new Error("http_404"); } }, true)).supported, "settings 실패는 미지원");
  ok(!(await detect("x.com", recs, "r", { txt: good.txt, json: async () => ({ urlSyncUX: "http://evil" }) }, true)).supported, "https 가 아닌 urlSyncUX 는 미지원");
})();
