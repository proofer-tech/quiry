// 호스트별 llms.txt 시험. 실행: npx -y tsx scripts/test-llms-host.ts
import assert from "node:assert/strict";
import { SEED } from "../src/lib/plan-table";
process.env.PUBLIC_BASE_URL = "https://quiry.me";
const { llmsBody } = await import("../src/lib/llms");
const hosts: [string, string, string][] = [
  ["quiry.me", "# quiry\n", "llms-family"],
  ["lead.quiry.me", "# quiry\n", "llms-family"],
  ["chat.quiry.me", "# quiry chat", "llms-chat"],
  ["form.quiry.me", "# quiry form", "llms-form"],
  ["link.quiry.me", "# quiry link", "llms-link"],
  ["term.quiry.me", "# quiry term", "llms-term"],
];
const titles = new Set<string>();
for (const [h, title, ref] of hosts) {
  const b = llmsBody(h);
  assert.ok(b.startsWith(title), `${h} 제목`);
  assert.ok(b.includes(`data-ref="${ref}"`), `${h} data-ref`);
  assert.equal([...b.matchAll(/data-ref="([^"]+)"/g)].every((m) => m[1] === ref), true, `${h} 다른 ref`);
  titles.add(b.split("\n")[0]);
}
// send 는 설치 코드가 없다
const send = llmsBody("send.quiry.me");
assert.ok(send.startsWith("# quiry send") && !send.includes("<script") && send.includes("create_send"));
titles.add(send.split("\n")[0]);
assert.equal(titles.size, 6); // 패밀리(quiry.me, lead 가 같은 제목)와 앱 다섯이 각자 다른 제목
assert.equal(llmsBody("lead.quiry.me"), llmsBody("quiry.me"));
// 앱별: 그 모듈만, 개별팩 이름과 가격, 패밀리 링크
assert.ok(llmsBody("form.quiry.me").includes('data-modules="form"') && !llmsBody("form.quiry.me").includes('data-modules="chat'));
assert.ok(llmsBody("term.quiry.me").includes('data-modules="term"'));
assert.ok(llmsBody("form.quiry.me").includes("form Business") && llmsBody("form.quiry.me").includes(SEED.appPacks.form.price_won.toLocaleString("en-US")));
for (const [h] of hosts.slice(2)) assert.ok(llmsBody(h).trimEnd().endsWith("(https://quiry.me/llms.txt)"), `${h} 패밀리 링크`);
// 아직 없는 장은 링크에서 빠진다
assert.ok(!llmsBody("link.quiry.me").includes("link-campaign") || /link-campaign\.md/.test(llmsBody("link.quiry.me")));
assert.ok(llmsBody("form.quiry.me").includes("/docs/forms.md"));
for (const h of [...hosts.map((x) => x[0]), "send.quiry.me"]) { const b = llmsBody(h); assert.ok(b.includes("/api/v1/claimable") && b.includes("claim_url_handling") && !b.includes("가져가기"), `${h} claimable`); }
console.log("ok");
