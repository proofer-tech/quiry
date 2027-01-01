// link 호스트의 /privacy 가 짧은 주소로 처리되지 않는지, 다른 짧은 주소는 그대로 처리되는지 proxy() 를 불러 확인한다. 깨지면 exit 1.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { NextRequest } from "next/server";

const asked: string[] = [];
// DB 대신: 모든 조회에 빈 결과를 준다(없는 링크)
const db = createServer((req, res) => { asked.push(req.url ?? ""); res.setHeader("content-type", "application/json"); res.end("[]"); });

db.listen(0, async () => {
  process.env.SUPABASE_URL = `http://127.0.0.1:${(db.address() as { port: number }).port}`;
  process.env.SUPABASE_SECRET_KEY = "x";
  try {
    const { proxy } = await import("../src/proxy");
    const { newHash } = await import("../src/lib/link-data");
    const open = (path: string) => proxy(new NextRequest(`https://link.quiry.me${path}`, { headers: { host: "link.quiry.me" } }));

    const privacy = await open("/privacy");
    assert.equal(privacy.headers.get("x-middleware-next"), "1", "/privacy 는 개인정보 처리방침 화면으로 지나간다");
    assert.equal(asked.length, 0, "/privacy 는 링크를 조회하지 않는다");

    const short = await open("/abc123");
    assert.match(short.headers.get("x-middleware-rewrite") ?? "", /\/link\/gone$/);
    assert.ok(asked.some((u) => u.includes("hash=eq.abc123")), "짧은 주소는 그대로 링크를 조회한다");

    // 해시는 앱만 만들고 언제나 6자라 privacy(7자) 링크는 만들 수 없다
    assert.equal(newHash().length, 6);
    console.log("ok link reserved");
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    db.close();
  }
});
