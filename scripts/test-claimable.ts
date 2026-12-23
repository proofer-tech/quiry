// 임시 워크스페이스 POST /api/v1/claimable 시험. 가짜 PostgREST(메모리)에 붙인다. DB 불필요.
// 실행: npx -y tsx --conditions=react-server scripts/test-claimable.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

type R = Record<string, unknown>;
const claimables: R[] = []; const wsList: Record<string, R> = {}; const widgets: Record<string, R> = {}; let n = 0;
const srv = createServer((req, res) => {
  let raw = ""; req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const u = new URL(req.url!, "http://x"); const last = u.pathname.split("/").pop()!; const single = (req.headers.accept ?? "").includes("object");
    const body = raw ? JSON.parse(raw) : null;
    const json = (v: unknown, h: Record<string, string> = {}) => { res.writeHead(200, { "content-type": "application/json", ...h }); res.end(req.method === "HEAD" ? "" : JSON.stringify(v)); };
    const match = (row: R) => [...u.searchParams].every(([k, v]) => {
      if (["select", "limit", "order"].includes(k)) return true;
      if (v.startsWith("eq.")) return String(row[k]) === v.slice(3);
      if (v === "is.null") return row[k] == null;
      if (v.startsWith("gte.")) return String(row[k]) >= v.slice(4);
      return true;
    });
    if (u.pathname.endsWith("/rpc/create_claimable_workspace")) {
      const id = `ws${++n}`, wid = `w${n}`; wsList[id] = { id, slug: body.p_slug }; widgets[wid] = { id: wid, key: body.p_widget_key };
      return json({ workspace_id: id, widget_id: wid });
    }
    if (last === "workspaces") { const slug = u.searchParams.get("slug"); if (slug) return json(Object.values(wsList).find((x) => `eq.${x.slug}` === slug) ?? null); return json(single ? wsList[u.searchParams.get("id")!.slice(3)] : []); }
    if (last === "widgets") return json(single ? widgets[u.searchParams.get("id")!.slice(3)] : []);
    if (last === "claimables") {
      if (req.method === "POST") {
        if (claimables.some((c) => c.origin === body.origin && !c.claimed_at && !c.retired_at)) { res.writeHead(409, { "content-type": "application/json" }); return res.end(JSON.stringify({ code: "23505", message: "dup" })); }
        const row = { ...body, claimed_at: null, retired_at: null, created_at: new Date().toISOString() }; claimables.push(row); return json(single ? row : [row]);
      }
      if (req.method === "PATCH") { claimables.filter(match).forEach((c) => Object.assign(c, body)); return json(null); }
      const rows = claimables.filter(match);
      return json(single ? rows[0] ?? null : rows, { "content-range": `0-${Math.max(rows.length - 1, 0)}/${rows.length}` });
    }
    res.statusCode = 404; json({});
  });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "test-secret";
process.env.PUBLIC_BASE_URL = "https://quiry.me";
const { POST } = await import("../src/app/api/v1/claimable/route");
const { CLAIMABLE } = await import("../src/lib/claimable-config");
const { claimCode } = await import("../src/lib/claimable");
const call = (b: unknown, ip = "1.1.1.1") => POST(new Request("http://x/api/v1/claimable", { method: "POST", headers: { "x-forwarded-for": ip }, body: JSON.stringify(b) }));

// 정상 생성
let r = await call({ origin: "https://shop.lovable.app/page", modules: ["chat", "form"], ref: "docs-lovable" });
assert.equal(r.status, 201);
const a = await r.json() as Record<string, string>;
assert.match(a.workspace, /^tmp-[0-9a-f]{10}$/);
assert.match(a.install_code, /data-modules="chat,form"/); assert.match(a.install_code, /data-ref="docs-lovable"/);
assert.match(a.claim_url, /^https:\/\/quiry\.me\/claim\/[A-Za-z0-9_-]{32}$/);
assert.ok(a.tell_user && a.claim_url_handling && a.expires_at);
// 응답에 코드 없음, DB 에는 원문 없음
const code = claimCode(String(claimables[0].id));
assert.equal(JSON.stringify(a).includes(code), false, "응답에 연결 코드가 있다");
assert.equal(JSON.stringify(claimables).includes(code), false, "DB 에 코드 원문이 있다");
assert.equal(JSON.stringify(claimables).includes(a.claim_url.split("/").pop()!), false, "DB 에 토큰 원문이 있다");
// 같은 origin 재호출: 새로 만들지 않고 같은 것
r = await call({ origin: "https://shop.lovable.app" });
assert.equal(r.status, 200); const b = await r.json() as Record<string, string>;
assert.equal(b.workspace, a.workspace); assert.equal(b.claim_url, a.claim_url); assert.equal(claimables.length, 1);
// 잘못된 입력
assert.equal((await call({ origin: "nope" })).status, 400);
assert.equal((await call({ origin: "https://x.com", modules: "chat" })).status, 400);
assert.equal((await call({ origin: "https://x.com", ref: "Bad Ref" })).status, 400);
// 빈도 제한: 한도까지 만들고 다음은 429(이미 1개 만들었음)
for (let i = 1; i < CLAIMABLE.createRate.perHour; i++) assert.equal((await call({ origin: `https://s${i}.vercel.app` })).status, 201);
assert.equal((await call({ origin: "https://over.vercel.app" })).status, 429);
assert.equal((await call({ origin: "https://over.vercel.app" }, "2.2.2.2")).status, 201); // 다른 IP 는 통과
assert.equal((await call({ origin: "https://shop.lovable.app" })).status, 200); // 기존 재호출은 제한과 무관
// 위젯 띠: 미리보기 주소 요청에만 코드가 있고, 그 밖의 호스트와 Origin 없음에는 본문에도 없다
const { GET } = await import("../src/app/api/widget/[op]/route");
const band = async (ws: string, origin: string | null) => { const h: Record<string, string> = {}; if (origin) h.origin = origin; const rr = await GET(new Request(`http://x/api/widget/claim?ws=${ws}&w=shop`, { headers: h }), { params: Promise.resolve({ op: "claim" }) }); return { text: await rr.text() }; };
const wantCode = claimCode(String(claimables[0].id));
for (const o of ["http://localhost:3000", "http://127.0.0.1:5173", "https://x.lovable.app", "https://a.b.vercel.app", "https://x.replit.dev", "https://x.netlify.app", "https://x.pages.dev", "https://x.github.io"]) {
  const t = (await band(a.workspace, o)).text; assert.ok(t.includes(wantCode), `${o} 에 코드가 없다`); assert.ok(JSON.parse(t).url.includes("/claim/"));
}
for (const o of ["https://shop.com", "https://evil-lovable.app", "https://lovable.app.evil.com", "null", null]) {
  const t = (await band(a.workspace, o)).text; assert.equal(t, "{}", `${o} 에 띠 응답이 있다`); assert.equal(t.includes(wantCode), false);
}
assert.equal((await band("acme", "http://localhost:3000")).text, "{}", "tmp- 아닌 워크스페이스");
claimables[0].expires_at = new Date(Date.now() - 1000).toISOString();
assert.equal((await band(a.workspace, "http://localhost:3000")).text, "{}", "기한 지난 것");
console.log("ok");
process.exit(0);
