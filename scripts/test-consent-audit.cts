// 동의 이력 열람 기록 시험: 같은 사람과 고객의 열람은 윈도 안에서 한 줄, 다른 고객은 새 줄, 내려받기(logProcessing)는 매번 한 줄.
// 메모리 가짜 PostgREST. 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-consent-audit.cts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const rows: any[] = [];
const srv = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const u = new URL(req.url!, "http://x");
    res.setHeader("content-type", "application/json");
    if (req.method === "POST") { const r = { id: rows.length + 1, created_at: new Date().toISOString(), ...JSON.parse(body) }; rows.push(r); res.statusCode = 201; return res.end(JSON.stringify(r)); }
    const eq = (k: string) => u.searchParams.get(k)?.replace(/^eq\./, "");
    const hit = rows.filter((r) => r.action === eq("action") && r.target_id === eq("target_id") && r.account_id === eq("account_id"));
    res.setHeader("content-range", `*/${hit.length}`);
    res.end("[]");
  });
});
(async () => {
  await new Promise<void>((r) => srv.listen(0, r));
  process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  process.env.SUPABASE_SECRET_KEY = "x";
  const { logConsentView, logProcessing } = await import("../src/lib/processing-log");
  const ctx = { account: { id: "a1", email: "a@x.co" }, workspace: { id: "w1" } } as any;
  assert.equal(await logConsentView(ctx, "c1"), true);
  assert.equal(await logConsentView(ctx, "c1"), false, "새로고침은 쌓지 않는다");
  assert.equal(await logConsentView(ctx, "c2"), true, "다른 고객은 남긴다");
  await logProcessing(ctx, "consent.export", { type: "contact", id: "c1" });
  await logProcessing(ctx, "consent.export", { type: "contact", id: "c1" });
  assert.deepEqual(rows.map((r) => r.action), ["consent.view", "consent.view", "consent.export", "consent.export"]);
  assert.ok(rows.every((r) => r.account_id === "a1" && r.target_type === "contact" && r.target_id));
  console.log("ok consent audit");
  srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
