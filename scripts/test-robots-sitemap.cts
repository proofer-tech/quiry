// 호스트별 robots 와 사이트맵 시험. 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-robots-sitemap.cts
const assert = require("node:assert/strict");
process.env.PUBLIC_BASE_URL = "https://quiry.me";
for (const k of ["FORM_BASE_URL", "LINK_BASE_URL", "SEND_BASE_URL", "TERM_BASE_URL"]) delete process.env[k];
let host = "";
const hp = require.resolve("next/headers");
require(hp);
require.cache[hp]!.exports = { headers: async () => new Headers({ host }) };
const robots = require("../src/app/robots").default;
const sitemap = require("../src/app/sitemap").default;
// 첫 화면의 metadata 만 본다. 화면 컴포넌트는 CSS 를 끌고 와서 대신 끼우고, chat 분기는 표식으로 확인한다
for (const [path, exports] of [["../src/app/LandingPage", { meta: () => "chat-meta" }], ["../src/app/FamilyLanding", {}]] as const) {
  const p = require.resolve(path);
  require.cache[p] = { id: p, filename: p, loaded: true, exports } as any;
}
const { generateMetadata } = require("../src/app/page");

// robots 규칙 판정: "*" 없이 접두어와 끝의 "$" 만 쓴다
const blocked = (rules: any, path: string) => [rules.disallow ?? []].flat().some((d: string) => (d.endsWith("$") ? path === d.slice(0, -1) : path.startsWith(d)));
const pair = (ko: string, en: string) => [ko, en].map((url) => ({ url, alternates: { languages: { ko, en } } }));

(async () => {
  if (process.argv[2] === "dump") {
    for (host of ["quiry.me", "chat.quiry.me", "link.quiry.me", "send.quiry.me"]) console.log(JSON.stringify([host, await robots(), await sitemap()]));
    return;
  }
  host = "term.quiry.me";
  const r = await robots();
  assert.equal(r.sitemap, "https://term.quiry.me/sitemap.xml");
  assert.equal(r.rules.allow, "/");
  for (const p of ["/console", "/console/acme", "/console?x=1", "/login", "/login?next=%2Fconsole", "/api", "/api/x"]) assert.ok(blocked(r.rules, p), `${p} 는 막는다`);
  // 워크스페이스 주소가 console, login, api 로 시작해도 공개 약관은 열린다
  for (const p of ["/", "/en", "/acme/terms", "/acme/privacy", "/acme/privacy/2", "/apiary/terms", "/login-lab/privacy", "/console-kr/terms"]) assert.ok(!blocked(r.rules, p), `${p} 는 연다`);
  assert.deepEqual(await sitemap(), pair("https://term.quiry.me/", "https://term.quiry.me/en"));

  host = "form.quiry.me";
  assert.equal((await robots()).sitemap, "https://form.quiry.me/sitemap.xml");
  assert.deepEqual(await sitemap(), [...pair("https://form.quiry.me", "https://form.quiry.me/en"), { url: "https://form.quiry.me/tally" }]);

  for (const h of ["quiry.me", "chat.quiry.me", "link.quiry.me", "send.quiry.me"]) {
    host = h;
    assert.equal((await robots()).sitemap, `https://${h}/sitemap.xml`);
    const urls = (await sitemap()).map((e: any) => e.url);
    assert.ok(urls.length && urls.every((u: string) => new URL(u).host === h), `${h} 사이트맵은 자기 주소만`);
  }
  host = "quiry.me";
  const home = await generateMetadata();
  assert.deepEqual(home.robots, { index: true, follow: true });
  assert.equal(home.alternates.canonical, "https://quiry.me");
  assert.equal(home.alternates.canonical, (await sitemap())[0].url);
  host = "chat.quiry.me";
  assert.equal(await generateMetadata(), "chat-meta");
  console.log("ok");
})().catch((e) => { console.error(e); process.exit(1); });
