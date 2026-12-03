// 로더 브라우저 검증용 서버: node scripts/loader-serve.mjs [포트]. public/ 과 scripts/fixtures/loader/ 를 내고, POST /api/widget/seen 본문을 /tmp/quiry-seen.log 에 쓴다
import http from "node:http"; import fs from "node:fs";
const root = new URL("../", import.meta.url).pathname, fx = root + "scripts/fixtures/loader/";
http.createServer((q, r) => {
  const p = new URL(q.url, "http://x").pathname;
  if (q.method === "POST") { let b = ""; q.on("data", c => b += c); q.on("end", () => { fs.appendFileSync("/tmp/quiry-seen.log", b + "\n"); r.end("ok"); }); return; }
  const f = p === "/m/x.js" ? fx + "x.js" : p.endsWith(".html") ? fx + p.slice(1) : root + "public" + p;
  fs.readFile(f, (e, d) => e ? (r.statusCode = 404, r.end()) : r.end(d));
}).listen(+process.argv[2] || 8765);
