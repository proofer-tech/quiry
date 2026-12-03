// 웹훅 요청 만들기와 보내기 시험(DB, 외부 전송 없음). 가짜 fetch 를 쓴다.
// 실행: npx -y tsx --conditions=react-server scripts/test-webhook.ts
import assert from "node:assert/strict";
import { formMessage, buildRequest, maskRequest, sendRequest, signWebhook, varsFor, webhookConfigSchema, webhookAdapter } from "../src/lib/notify/adapters/webhook";
import { safeUrl } from "../src/lib/favicon";
import type { NotificationRow } from "../src/lib/notify/types";

const n: NotificationRow = { id: "n1", workspace_id: "w", type: "conversation.opened", audience: "operator", conversation_id: "c1", recipient_account_id: null, recipient_contact_id: null,
  payload: { workspace_name: "ws", title: '새 "문의"', lines: ["줄1\n줄2"], url: "https://x.test/a?b=1&c=2" } };
const base = { url: "https://hook.example.com/p", secret: "s".repeat(16) };
const cfg = (o: object) => webhookConfigSchema.parse({ ...base, ...o });
const vars = (include: boolean) => varsFor(n, { widget: "위젯", contact: { name: "홍", email: "h@e.com" }, includeContact: include, now: new Date("2026-01-01T00:00:00Z") });
let pass = 0;
const t = async (name: string, f: () => unknown) => { await f(); pass++; console.log("PASS", name); };

await t("프리셋 4개는 각 서비스 형식, 사용자 query/headers/body 무시", () => {
  const user = { query: [{ key: "a", value: "b", enabled: true }], headers: [{ key: "X-U", value: "1", enabled: true }], body: { type: "raw", raw: "zzz", form: [], json: "", content_type: "text/x" }, method: "GET" };
  for (const [p, key] of [["discord", "content"], ["teams", "text"], ["google_chat", "text"]] as const) {
    const r = buildRequest(cfg({ preset: p, ...user }), vars(false), "n1");
    assert.equal(r.method, "POST"); assert.equal(r.url, base.url + "");
    assert.ok(!("x-u" in r.headers) && !("X-U" in r.headers));
    const b = JSON.parse(r.body!); assert.ok(typeof b[key] === "string" && b[key].includes("새 \"문의\""));
    assert.equal(r.headers["x-quiry-signature"], signWebhook(base.secret, r.body!));
  }
});
await t("slack 프리셋은 채널톡 알림 모양(새 문의, 고객 메시지, 이스케이프, 이름, include_contact)", () => {
  const mk = (type: string, extra: object, inc: boolean, contact: { name?: string; email?: string }) => {
    const nn: NotificationRow = { ...n, type, payload: { ...n.payload, workspace_name: "프루퍼 <주>", page_url: "https://proofer.tech/consulting?a=1", last_at: "2026-01-01T00:00:00Z", lines: ["안녕 & <b>", "둘째 줄"], ...extra } };
    const r = buildRequest(cfg({ preset: "slack", include_contact: inc }), varsFor(nn, { contact, includeContact: inc }), "n1");
    assert.equal(r.method, "POST"); return JSON.parse(r.body!);
  };
  const a = mk("conversation.opened", {}, false, { name: "김서연", email: "k@e.com" });
  assert.equal(a.text, "김서연 님이 새로 문의했어요 (프루퍼 &lt;주&gt;)");
  assert.deepEqual(a.attachments, [{ color: "#344FE0", title: "김서연", title_link: n.payload.url, text: "안녕 &amp; &lt;b&gt;\n둘째 줄", footer: "proofer.tech · /consulting", ts: 1767225600, mrkdwn_in: ["text"] }]);
  assert.equal(mk("message.from_contact", {}, false, { name: "김서연" }).text, "김서연 님이 메시지를 보냈어요 (프루퍼 &lt;주&gt;)");
  const off = mk("message.from_contact", {}, false, { name: "", email: "k@e.com" });
  assert.equal(off.attachments[0].title, "고객"); assert.ok(!JSON.stringify(off).includes("k@e.com"));
  assert.equal(mk("message.from_contact", {}, true, { name: "", email: "k@e.com" }).attachments[0].title, "k@e.com");
  assert.equal(mk("message.from_contact", {}, true, { name: "", email: "" }).attachments[0].title, "이름 없는 고객");
  assert.equal(mk("message.from_contact", { page_url: "" }, false, { name: "홍" }).attachments[0].footer, undefined);
  assert.equal(mk("message.from_contact", { lines: ["가".repeat(4000)] }, false, { name: "홍" }).attachments[0].text.length, 3000);
});
await t("custom JSON 은 값을 이스케이프하고 결과가 JSON", () => {
  const r = buildRequest(cfg({ body: { type: "json", json: '{"t":"{{title}}","l":"{{lines}}"}' } }), vars(false), "n1");
  assert.deepEqual(JSON.parse(r.body!), { t: '새 "문의"', l: "줄1\n줄2" }); assert.equal(r.headers["Content-Type"], "application/json");
});
await t("JSON 이 깨지면 만들지 않는다", () => assert.throws(() => buildRequest(cfg({ body: { type: "json", json: '{"t":{{title}}' } }), vars(false), "n1"), /invalid_json/));
await t("쿼리 값 URL 인코딩, form 은 urlencoded", () => {
  const r = buildRequest(cfg({ query: [{ key: "q", value: "{{url}}", enabled: true }, { key: "off", value: "1", enabled: false }], body: { type: "form", form: [{ key: "t", value: "{{title}}", enabled: true }] } }), vars(false), "n1");
  assert.ok(r.url.includes("q=https%3A%2F%2Fx.test%2Fa%3Fb%3D1%26c%3D2")); assert.ok(!r.url.includes("off"));
  assert.equal(r.body, "t=%EC%83%88%20%22%EB%AC%B8%EC%9D%98%22"); assert.equal(r.headers["Content-Type"], "application/x-www-form-urlencoded");
});
await t("GET 은 본문 없음, 서명은 빈 문자열", () => {
  const r = buildRequest(cfg({ method: "GET", body: { type: "json", json: "{}" } }), vars(false), "n1");
  assert.equal(r.body, null); assert.ok(!("Content-Type" in r.headers)); assert.equal(r.headers["x-quiry-signature"], signWebhook(base.secret, ""));
});
await t("고정 헤더가 사용자 헤더보다 우선(대소문자 무시)", () => {
  const r = buildRequest(cfg({ headers: [{ key: "x-Quiry-Signature", value: "evil", enabled: true }, { key: "content-type", value: "evil", enabled: true }, { key: "X-Ok", value: "1", enabled: true }], body: { type: "raw", raw: "hi", content_type: "text/plain" } }), vars(false), "n1");
  assert.equal(r.headers["x-quiry-signature"], signWebhook(base.secret, "hi")); assert.equal(r.headers["Content-Type"], "text/plain"); assert.equal(r.headers["X-Ok"], "1");
  assert.ok(!Object.keys(r.headers).includes("x-Quiry-Signature") && !Object.keys(r.headers).includes("content-type"));
});
await t("include_contact=false 면 연락처 비움, true 면 채움", () => {
  const body = { type: "raw", raw: "{{contact.name}}|{{contact.email}}" };
  assert.equal(buildRequest(cfg({ body }), vars(false), "n1").body, "|"); assert.equal(buildRequest(cfg({ body }), vars(true), "n1").body, "홍|h@e.com");
});
await t("헤더 줄바꿈은 저장 검증에서 거부", () => assert.equal(webhookConfigSchema.safeParse({ ...base, headers: [{ key: "A", value: "x\r\nB: y", enabled: true }] }).success, false));
await t("미리 보기는 서명과 민감 헤더를 가린다", () => {
  const m = maskRequest(buildRequest(cfg({ headers: [{ key: "Authorization", value: "Bearer abc", enabled: true }], body: { type: "none" } }), vars(false), "n1"));
  assert.equal(m.headers.Authorization, "••••"); assert.match(m.headers["x-quiry-signature"], /^.{4}….{4}$/);
});
await t("사설 주소, http, localhost 는 fetch 전에 막는다", async () => {
  let called = 0; const fetch = (async () => { called++; return new Response(null, { status: 200 }); }) as typeof globalThis.fetch;
  for (const u of ["https://127.0.0.1/x", "https://10.0.0.5/x", "https://[::1]/x", "https://169.254.169.254/x", "http://example.com/x", "https://localhost/x"]) {
    const r = await sendRequest({ method: "POST", url: u, headers: {}, body: "{}" }, { fetch, safeUrl });
    assert.equal(r.status, "failed", u);
  }
  assert.equal(called, 0);
});
await t("공개 주소는 redirect manual 로 보내고 상태 코드와 시간을 돌려준다", async () => {
  let seen: RequestInit | undefined; const fetch = (async (_u: unknown, init: RequestInit) => { seen = init; return new Response(null, { status: 302 }); }) as unknown as typeof globalThis.fetch;
  const r = await sendRequest({ method: "POST", url: "https://1.1.1.1/x", headers: { a: "b" }, body: "{}" }, { fetch, safeUrl });
  assert.equal(seen?.redirect, "manual"); assert.equal(r.response_status, 302); assert.equal(r.status, "failed"); assert.equal(typeof r.duration_ms, "number");
});
await t("옛 설정(url, secret 만)은 예전 고정 JSON 으로 나간다", async () => {
  const orig = globalThis.fetch; let init: RequestInit | undefined;
  globalThis.fetch = (async (_u: unknown, i: RequestInit) => { init = i; return new Response(null, { status: 200 }); }) as unknown as typeof fetch;
  try {
    const r = await webhookAdapter.send(n, {}, { url: "https://1.1.1.1/h", secret: base.secret });
    assert.equal(r.status, "sent"); const b = JSON.parse(String(init!.body)); assert.deepEqual(Object.keys(b), ["id", "type", "audience", "workspace_id", "conversation_id", "title", "lines", "url", "sent_at"]);
    assert.deepEqual(b.lines, n.payload.lines); assert.equal((init!.headers as Record<string, string>)["x-quiry-signature"], signWebhook(base.secret, String(init!.body)));
  } finally { globalThis.fetch = orig; }
});
await t("설문 변경: events 기본은 꺼짐, 여섯 이벤트 허용, 변수와 프리셋 문구", () => {
  assert.deepEqual(cfg({}).events, ["conversation.opened", "message.from_contact"]);
  const all = ["form.created", "form.updated", "form.status_changed", "form.deleted", "form.locked", "form.unlocked"];
  assert.deepEqual(cfg({ events: all }).events, all); assert.throws(() => cfg({ events: ["form.x"] }));
  const fn: NotificationRow = { ...n, type: "form.status_changed", conversation_id: null, payload: { workspace_name: "ws", title: "", lines: [], url: "https://f.test/ws/f/1", form_id: "f1", form_name: "다목적 문의", status: "archived", locale: "ko" } };
  const v = varsFor(fn, { includeContact: false });
  assert.equal(v["form.id"], "f1"); assert.equal(v["form.name"], "다목적 문의"); assert.equal(v.started_via, "");
  assert.equal(vars(false).started_via, ""); assert.equal(vars(false)["form.name"], "");
  const body = (p: string) => JSON.parse(buildRequest(cfg({ preset: p }), v, "n1").body!);
  assert.equal(body("slack").text, "설문 '다목적 문의'를 보관했어요");
  assert.equal(body("discord").content, "**설문 '다목적 문의'를 보관했어요**\nhttps://f.test/ws/f/1");
  assert.equal(formMessage("ko", "form.created", "", "설문A"), "설문 '설문A'를 만들었어요"); assert.equal(formMessage("ko", "form.locked", "", "견적"), "설문 '견적'이 한도로 잠겼어요"); assert.equal(formMessage("en", "form.deleted", "", "A"), "Form 'A' was deleted");
  assert.ok(body("teams").text.includes("보관했어요")); assert.ok(body("google_chat").text.startsWith("설문 '다목적 문의'를 보관했어요"));
});
console.log(`${pass} passed`);
