// CIMD client_id 검증과 SSRF 차단 시험(DB 불필요). 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-cimd.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { allowedRedirect, cimdUrl, fetchDoc, privateIp } from "../src/lib/oauth";

for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1"]) assert.ok(privateIp(ip), ip);
for (const ip of ["8.8.8.8", "160.79.104.10", "2606:4700::1111"]) assert.ok(!privateIp(ip), ip);

assert.ok(cimdUrl("https://claude.ai/oauth/client.json"));
for (const u of ["http://claude.ai/a.json", "https://claude.ai/", "https://localhost/a.json", "https://127.0.0.1/a.json", "https://[::1]/a.json", "https://u:p@claude.ai/a.json", "https://claude.ai/a.json#x", "https://claude.ai/a/../b.json", "not a url"]) assert.equal(cimdUrl(u), null, u);

assert.ok(allowedRedirect("https://claude.ai/api/mcp/auth_callback"));
assert.ok(allowedRedirect("http://localhost:3000/cb"));
assert.ok(!allowedRedirect("https://evil.example/cb"));

// 루프백 주소로 가는 https 요청은 연결 전에 막혀 null 이다(서버는 접속을 못 받는다)
let hit = 0;
const srv = createServer(() => { hit++; }).listen(0);
const port = (srv.address() as { port: number }).port;
assert.equal(await fetchDoc(new URL(`https://localhost:${port}/a.json`)), null);
assert.equal(hit, 0);
srv.close();
console.log("ok");
