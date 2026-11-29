// OG 가져오기 시험(외부망 불필요, 로컬 서버 사용). 실행: npx -y tsx scripts/test-og.ts
import assert from "node:assert/strict";
import http from "node:http";
import { firstUrl, isPrivateIp, parseOg, fetchLink, linkAttachments } from "../src/lib/og";

for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.0.1", "169.254.169.254", "::1", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "0.0.0.0"]) assert.ok(isPrivateIp(ip), ip);
for (const ip of ["8.8.8.8", "93.184.216.34", "2606:4700::1111"]) assert.ok(!isPrivateIp(ip), ip);

assert.equal(firstUrl("보세요 https://a.com/x). 그리고 https://b.com"), "https://a.com/x");
assert.equal(firstUrl("링크 없음"), null);

const og = parseOg('<head><meta property="og:title" content="제목 &amp; 하나"><meta property="og:image" content="/img/a.png"><meta property="og:site_name" content="사이트"><link rel="shortcut icon" href="/f.png"></head>', "https://e.com/p/q");
assert.deepEqual(og, { favicon: "https://e.com/f.png", title: "제목 & 하나", description: undefined, image: "https://e.com/img/a.png", site: "사이트" });

// 사설 IP(loopback 서버)는 거부: 서버가 떠 있어도 가져오지 않는다
let hit = 0;
const srv = http.createServer((_, res) => { hit++; res.setHeader("content-type", "text/html"); res.end('<meta property="og:title" content="x">'); });
await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
assert.equal(parseOg('<title>t</title>', "https://e.com/a")?.favicon, "https://e.com/favicon.ico");
const port = (srv.address() as { port: number }).port;
assert.equal(await fetchLink(`http://127.0.0.1:${port}/`), null);
assert.equal(await fetchLink(`http://localhost:${port}/`), null);
assert.equal(hit, 0);
srv.close();

// 타임아웃: 응답이 없는 공개형 주소 대신 외부망 없이 확인하려고 getHtml 의 마감 시간을 0 에 가깝게 준다
assert.deepEqual(await linkAttachments("https://example.invalid/ 보세요", 1), []);
assert.deepEqual(await linkAttachments("링크 없는 메시지"), []);
console.log("ok");
