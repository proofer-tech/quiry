// 예전 고객 주소(/console/<ws>/contacts...)가 lead 호스트로 영구 이동하는지, lead 호스트 판정과 다시 쓰기 규칙. 깨지면 exit 1.
import assert from "node:assert/strict";
import { LEAD_HOST, callbackOrigin, enterPath, leadUrl } from "../src/lib/base-url";
import OldContacts from "../src/app/console/[ws]/contacts/page";
import OldContact from "../src/app/console/[ws]/contacts/[id]/page";
import OldFields from "../src/app/console/[ws]/settings/contact-fields/page";
import config from "../next.config";
import ptr from "next/dist/compiled/path-to-regexp";
const { match } = ptr as unknown as { match: (s: string) => (p: string) => { params: Record<string, string> } | false };

async function target(run: () => Promise<unknown>) {
  try { await run(); } catch (e) { const d = (e as { digest?: string }).digest ?? ""; const [tag, , url, status] = d.split(";"); assert.equal(tag, "NEXT_REDIRECT"); return { url, status }; }
  throw new Error("리다이렉트가 일어나지 않았다");
}
(async () => {
  assert.equal(await target(() => OldContacts({ params: Promise.resolve({ ws: "acme" }), searchParams: Promise.resolve({ q: "kim", tag: ["a", "b"] }) })).then((r) => `${r.url}|${r.status}`), "https://lead.quiry.me/console/acme?q=kim&tag=a&tag=b|308");
  assert.equal(await target(() => OldContact({ params: Promise.resolve({ ws: "acme", id: "c1" }) })).then((r) => r.url), "https://lead.quiry.me/console/acme/contacts/c1");
  assert.equal(await target(() => OldFields({ params: Promise.resolve({ ws: "acme" }) })).then((r) => r.url), "/console/acme/settings/app/lead/fields?app=lead");
  assert.equal(leadUrl("acme"), "https://lead.quiry.me/console/acme");
  assert.ok(LEAD_HOST.test("lead.quiry.me") && LEAD_HOST.test("lead.localhost:3000") && !LEAD_HOST.test("send.quiry.me"));
  assert.equal(enterPath("lead.quiry.me", "acme"), "/console/acme");
  assert.equal(callbackOrigin("lead.quiry.me"), "https://lead.quiry.me");
  // 다시 쓰기: lead 호스트의 /console/<ws> 규칙만 /lead 아래로 간다. /console 자체와 api, login 은 건드리지 않는다
  const rw = (await config.rewrites!()) as { beforeFiles: { source: string; destination: string; has?: { value: string }[] }[] };
  const rules = rw.beforeFiles.filter((r) => r.has?.[0]?.value.startsWith("lead"));
  const hit = (path: string) => { for (const r of rules) { const m = match(r.source)(path); if (m) return r.destination.replace(/:(\w+)/g, (_, k) => (m.params as Record<string, string>)[k]); } return null; };
  assert.equal(hit("/console/acme"), "/lead/acme"); assert.equal(hit("/console/acme/contacts/c1"), "/lead/acme/contacts/c1");
  assert.equal(hit("/console/acme/fields"), "/lead/acme/fields"); assert.equal(hit("/console/acme/import"), "/lead/acme/import");
  assert.equal(hit("/console"), null); assert.equal(hit("/api"), null); assert.equal(hit("/login"), null);
  // 옛 /<ws> 주소는 lead 호스트에서 /console/<ws> 로 임시 이동한다
  const rd = (await config.redirects!()).filter((r) => r.has?.[0] && "value" in r.has[0] && r.has[0].value?.startsWith("lead"));
  const moved = (path: string) => { for (const r of rd) { const m = match(r.source)(path); if (m) return `${r.destination.replace(/:(\w+)/g, (_, k) => (m.params as Record<string, string>)[k])}|${r.permanent}`; } return null; };
  assert.equal(moved("/acme"), "/console/acme|false"); assert.equal(moved("/acme/contacts/c1"), "/console/acme/contacts/c1|false");
  assert.equal(moved("/console/acme"), null); assert.equal(moved("/api"), null);
  console.log("ok");
})();
