// 위젯 이름/언어 변경의 contact.updated 시험(DB 없이, fetch 가짜): 발행, 두 번 불러도 한 번, 웹훅 소비자 멱등, 소비자 등록.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-contact-updated.ts
import assert from "node:assert/strict";
process.env.SUPABASE_URL = "http://127.0.0.1:1"; process.env.SUPABASE_SECRET_KEY = "x";
const WS = "00000000-0000-0000-0000-0000000000a1", C = "00000000-0000-0000-0000-0000000000c1";
const contact: Record<string, unknown> = { workspace_id: WS, name: null, locale: "ko" };
const events: { type: string; actor: unknown; payload: { changed: string[] } }[] = [];
const notifs: Record<string, unknown>[] = []; let deliveries = 0;
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const u = new URL(String(input)), m = init?.method ?? "GET", body = init?.body ? JSON.parse(String(init.body)) : null, tbl = u.pathname.split("/").pop()!;
  if (tbl === "emit_event") { events.push({ type: body.p_type, actor: body.p_actor, payload: body.p_payload }); return json(1); }
  if (tbl === "contacts" && m === "GET") return json(contact);
  if (tbl === "contacts" && m === "PATCH") { // 조건 name is null 을 흉내낸다
    if (u.searchParams.get("name") === "is.null" && contact.name !== null) return json([]);
    Object.assign(contact, body); return json([{ id: C }]);
  }
  if (tbl === "workspaces") return json({ id: WS, slug: "w", name: "W", settings: {}, owner_account_id: null, locked_at: null });
  if (tbl === "channel_adapters") return json([{ id: "a1", kind: "webhook", config: { events: ["contact.updated"] } }]);
  if (tbl === "notifications" && m === "GET") return json(notifs.filter((n) => (n.payload as { batch_key: string }).batch_key === String(u.searchParams.get("payload->>batch_key")).replace("eq.", "")).map((n) => ({ id: "n" })));
  if (tbl === "notifications" && m === "POST") { notifs.push(body); return json({ id: "n" + notifs.length, ...body }); }
  if (tbl === "deliveries" && m === "POST") { deliveries++; return json({ id: "d" }); }
  return json([]);
}) as typeof fetch;

const lead = await import("../src/lib/lead");
await lead.setName(C, "홍길동");
assert.deepEqual(events.map((e) => [e.type, e.actor, e.payload.changed]), [["contact.updated", { type: "contact", id: C }, ["name"]]], "이름 변경: changed 와 actor contact");
await lead.setName(C, "홍길동"); await lead.setLocale(C, "ko");
assert.equal(events.length, 1, "같은 값을 다시 써도 이벤트는 늘지 않는다");
await lead.setLocale(C, "en");
assert.deepEqual(events[1].payload.changed, ["locale"], "언어 변경");
await lead.setName(C, "다른 이름", true);
assert.equal(events.length, 2, "onlyIfEmpty 는 이름이 있으면 건드리지 않는다");

// 웹훅 소비자: 같은 이벤트 두 번 -> 알림 한 건, 발송 한 번
const { onContactUpdatedWebhook } = await import("../src/lib/notify/contact-updated");
const ev = { id: 7, workspace_id: WS, type: "contact.updated", aggregate_type: "contact", aggregate_id: C, actor: { type: "contact", id: C }, payload: { contact_id: C, changed: ["name"] }, created_at: "" };
const deps = { now: () => new Date(), schedule: async () => {}, adapter: () => ({ targetSchema: { safeParse: () => ({ success: true }) }, send: async () => ({ status: "sent" }) }) } as never;
const r1 = await onContactUpdatedWebhook(ev, deps), r2 = await onContactUpdatedWebhook(ev, deps);
assert.equal(r1.result, "sent"); assert.equal(r2.result, "duplicate"); assert.equal(notifs.length, 1); assert.equal(deliveries, 1, "두 번 받아도 한 번만 발송");
assert.equal((await onContactUpdatedWebhook({ ...ev, payload: { ...ev.payload, imported: true } }, deps)).result, "ignored", "가져오기 이벤트는 건너뛴다");

// 실시간 구독(on_event_inserted 가 op 채널에 전부 방송)과 웹훅 목록, 소비자 등록
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
const { appOfEvent } = await import("../src/lib/webhook-events");
assert.equal(appOfEvent("contact.updated"), "lead", "웹훅 화면에서 고를 수 있다");
assert.match(readFileSync("src/lib/handlers/notify.ts", "utf8"), /on: \["contact\.updated"\]/, "소비자 등록");
assert.ok(/op:/.test(execSync("grep -rh \"'op:'\" supabase/migrations | head -3").toString()), "운영자 실시간 채널 op:<ws> 는 모든 이벤트를 방송한다");
console.log("contact-updated: ok");
