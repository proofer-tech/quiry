// 알림 설정 audit 이벤트 시험: internal 로 한 줄 남고 시크릿 값이 없으며, 소비자가 같은 이벤트를 두 번 받아도 결과가 같다. DB 불필요.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-notify-audit.ts
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const events: Record<string, any>[] = [];
const srv = createServer((req, res) => {
  let raw = ""; req.on("data", (c) => (raw += c));
  req.on("end", () => { if (req.url!.endsWith("/rpc/emit_event")) events.push(JSON.parse(raw)); res.setHeader("content-type", "application/json"); res.end("1"); });
});
await new Promise<void>((r) => srv.listen(0, r));
process.env.SUPABASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
process.env.SUPABASE_SECRET_KEY = "x";

// next/navigation 은 react-server 조건에서 불러지지 않으므로 시험에서는 빈 모듈로 대체한다
const Mod = (await import("node:module")).default as any;
const load = Mod._load;
Mod._load = function (req: string, ...a: unknown[]) { return /next\/(navigation|cache|headers)(\.js)?$|components\/navigation/.test(req) ? { redirect() {}, notFound() {}, revalidatePath() {}, cookies() {}, headers() {} } : load.call(this, req, ...a); };
const { audit } = await import("../src/lib/settings");
const ctx = { workspace: { id: "w1" }, account: { id: "a1" } } as never;
const NAMES = ["notification.rules_updated", "adapter.toggled", "webhook.created", "webhook.url_changed", "webhook.updated", "webhook.deleted",
  "webhook.secret_revealed", "webhook.secret_rotated", "notification.sites_updated", "subscription.email_saved", "subscription.updated", "subscription.removed"];
for (const n of NAMES) await audit(ctx, n, "channel_adapter", "x1");
assert.equal(events.length, NAMES.length);
for (const e of events) assert.equal(e.p_payload.visibility, "internal");
assert.ok(!JSON.stringify(events).includes("secret\":"), "payload 에 시크릿 값 없음");

// 소비자 멱등: 같은 이벤트를 두 번 넘겨도 로그 결과가 같다
await import("../src/lib/handlers/trace");
const { dispatchEvent } = await import("../src/lib/handlers/index");
const logs: string[] = []; const orig = console.log; console.log = (m: string) => logs.push(m);
const ev = { id: 7, type: "webhook.secret_rotated", aggregate_type: "channel_adapter", aggregate_id: "x1" } as never;
await dispatchEvent(ev); await dispatchEvent(ev);
console.log = orig;
assert.equal(logs.length, 2); assert.equal(logs[0], logs[1]);
srv.close(); console.log("notify-audit ok");
