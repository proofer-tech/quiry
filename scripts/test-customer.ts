// 고객 계정 규칙 시험(DB 불필요). 실행: npx -y tsx scripts/test-customer.ts
import assert from "node:assert/strict";
import { CODE_MAX_ATTEMPTS, CODE_TTL_MS, COOKIE, clearCookies, hashCode, hashToken, judgeCode, newCode, newToken, pickMergeable, readCookie, sessionCookies } from "../src/lib/customer-core";

const S = "s3cret", now = Date.now();
const row = (code: string, o: Partial<{ attempts: number; expires_at: string; consumed_at: string | null }> = {}) =>
  ({ code_hash: hashCode(code, S), attempts: 0, expires_at: new Date(now + CODE_TTL_MS).toISOString(), consumed_at: null, ...o });

// 코드 모양과 10분 유효
assert.match(newCode(), /^\d{6}$/); assert.equal(CODE_TTL_MS, 600_000);
assert.equal(judgeCode(row("123456"), "123456", S, now), "ok");
assert.equal(judgeCode(row("123456"), " 123456 ", S, now), "ok");
assert.equal(judgeCode(row("123456"), "000000", S, now), "code_mismatch");
assert.equal(judgeCode(row("123456", { expires_at: new Date(now - 1).toISOString() }), "123456", S, now), "code_expired");
assert.equal(judgeCode(row("123456", { consumed_at: new Date().toISOString() }), "123456", S, now), "code_expired");
assert.equal(judgeCode(null, "123456", S, now), "code_expired");
// 시도 횟수 제한: 5회를 넘으면 맞는 코드도 거절
assert.equal(judgeCode(row("123456", { attempts: CODE_MAX_ATTEMPTS }), "123456", S, now), "too_many_attempts");
assert.equal(judgeCode(row("123456", { attempts: CODE_MAX_ATTEMPTS - 1 }), "123456", S, now), "ok");
assert.throws(() => hashCode("1", ""), /link_secret_missing/);

// 쿠키: /c 와 /api/c 두 경로, HttpOnly. 지우기는 Max-Age=0
const tok = newToken();
const c = sessionCookies(tok, true);
assert.equal(c.length, 2); assert.ok(c[0].includes("Path=/c;") && c[1].includes("Path=/api/c;"));
assert.ok(c.every((x) => x.includes("HttpOnly") && x.includes("Secure") && x.startsWith(`${COOKIE}=${tok};`)));
assert.ok(clearCookies(false).every((x) => x.includes("Max-Age=0") && !x.includes("Secure")));
assert.equal(readCookie(`a=1; ${COOKIE}=${tok}; b=2`), tok); assert.equal(readCookie("a=1"), null); assert.equal(readCookie(`${COOKIE}=`), null);
assert.notEqual(hashToken(tok), tok); assert.equal(hashToken(tok), hashToken(tok));

// 합치기: 이 기기 연락처 중 연락처 이메일이 로그인 이메일과 같은 것만
const ids = [{ contact_id: "c1", kind: "email", value: "A@x.com" }, { contact_id: "c2", kind: "email", value: "b@x.com" }, { contact_id: "c3", kind: "phone", value: "a@x.com" }, { contact_id: "c9", kind: "email", value: "a@x.com" }];
assert.deepEqual(pickMergeable(["c1", "c2", "c3"], ids, "a@x.com"), ["c1"]); // c2 다른 이메일, c3 이메일 아님, c9 이 기기 것 아님
assert.deepEqual(pickMergeable(["c2"], ids, "a@x.com"), []);
console.log("customer: ok");

// 문의함: 같은 이메일로 두 사이트에 남긴 문의가 둘 다 나오고, 한쪽 표시를 끄면 그쪽이 빠진다
import { buildDrawer, buildInbox, isOpenNow, type InboxConv, type InboxSite } from "../src/lib/customer-core";
const H = { tz: "Asia/Seoul", days: [0, 1, 2, 3, 4, 5, 6], start: "09:00", end: "18:00" };
const site = (id: string, show = true, hours = H): InboxSite => ({ id, workspace_id: "w" + id, key: "k" + id, page_slug: "p" + id, name: "N" + id, display_name: null, favicon_url: null, show_in_app: show, business_hours: hours });
const cv = (id: string, widget_id: string, at: string, unread = 0, status = "open"): InboxConv => ({ id, workspace_id: "w" + widget_id, widget_id, status, last_message_at: at, last_message_preview: null, last_message_sender: null, contact_unread_count: unread });
const cs = [cv("a", "A", "2026-11-01T00:00:00Z", 2), cv("b", "B", "2026-11-03T00:00:00Z"), cv("c", "A", "2026-11-02T00:00:00Z", 0, "closed")];
assert.deepEqual(buildInbox(cs, [site("A"), site("B")]).map((c) => c.id), ["b", "c", "a"]); // 최근순 한 목록, 두 사이트 모두
assert.deepEqual(buildInbox(cs, [site("A"), site("B")], { site: "A" }).map((c) => c.id), ["c", "a"]);
assert.deepEqual(buildInbox(cs, [site("A"), site("B")], { view: "unread" }).map((c) => c.id), ["a"]);
assert.deepEqual(buildInbox(cs, [site("A"), site("B", false)]).map((c) => c.id), ["c", "a"]); // B 표시 끔
assert.deepEqual(buildInbox(cs, [site("A")]).map((c) => c.id), ["c", "a"]); // 사이트 정보 없는 문의는 뺀다
const d = buildDrawer(cs, [site("A"), site("B", false)], Date.parse("2026-11-02T03:00:00Z")); // 서울 12시
assert.equal(d.length, 1); assert.deepEqual([d[0].site_id, d[0].unread, d[0].active, d[0].closed, d[0].open_now], ["A", 2, 1, 1, true]);
assert.equal(isOpenNow(H, Date.parse("2026-11-02T10:00:00Z")), false); // 서울 19시
assert.equal(isOpenNow({ ...H, days: [1] }, Date.parse("2026-11-01T03:00:00Z")), false); // 일요일
console.log("inbox: ok");

// 앱 알림: 푸시 내용, /c/sw.js 의 push 와 notificationclick
import { readFileSync } from "node:fs";
import { replyPush } from "../src/lib/customer-core";
const psite = { page_slug: "acme", name: "Acme", display_name: null as string | null };
assert.deepEqual(replyPush(psite, "c1", "안녕"), { title: "Acme", body: "안녕", url: "/c/acme/c1", tag: "c1" });
assert.equal(replyPush({ ...psite, display_name: "에이크미" }, "c1", "x").title, "에이크미");
assert.equal(replyPush(psite, "c1", "가".repeat(500)).body.length, 300);
(async () => {
  const listeners: Record<string, (e: unknown) => void> = {}, shown: { title: string; opts: { data: { url: string } } }[] = [], opened: string[] = [];
  const self = {
    addEventListener: (n: string, f: (e: unknown) => void) => { listeners[n] = f; },
    skipWaiting() {}, clients: { claim() {}, matchAll: async () => [], openWindow: async (u: string) => { opened.push(u); } },
    registration: { showNotification: async (title: string, opts: { data: { url: string } }) => { shown.push({ title, opts }); } },
  };
  new Function("self", "URL", readFileSync("public/c/sw.js", "utf8"))(self, URL);
  const run = async (e: Record<string, unknown>, name: string) => { let p: Promise<unknown> = Promise.resolve(); listeners[name]({ ...e, waitUntil: (x: Promise<unknown>) => { p = x; } }); await p; };
  await run({ data: { json: () => replyPush(psite, "c1", "답장") } }, "push");
  assert.equal(shown[0].title, "Acme"); assert.equal(shown[0].opts.data.url, "/c/acme/c1");
  await run({ notification: { close() {}, data: shown[0].opts.data } }, "notificationclick");
  assert.deepEqual(opened, ["/c/acme/c1"]); // 열린 앱 창이 없으면 그 문의 화면을 연다
})().then(() => console.log("push: ok"));

// 위젯 -> /c/ 이어받기 코드: 메모리 저장소로 발급과 교환을 돌린다(저장소는 꺼내면 지우는 실제 동작과 같다)
import { HANDOFF_TTL_MS, exchangeHandoff, hashHandoff, newHandoffCode, type HandoffRow } from "../src/lib/customer-core";
{
  const rows = new Map<string, HandoffRow>();
  const store = { take: async (h: string) => { const r = rows.get(h) ?? null; rows.delete(h); return r; } };
  const issue = (ws: string, contact: string, at = now) => { const code = newHandoffCode(); rows.set(hashHandoff(code, S), { workspace_id: ws, contact_id: contact, expires_at: new Date(at + HANDOFF_TTL_MS).toISOString() }); return code; };
  assert.match(newHandoffCode(), /^[2-9A-HJKMNP-Z]{8}$/);
  const bad = (p: Promise<unknown>) => assert.rejects(p, /handoff_invalid/);
  const a = issue("wsA", "c1");
  assert.deepEqual((await exchangeHandoff(store, a.toLowerCase(), S, "wsA", now)).contact_id, "c1"); // 같은 contact
  await bad(exchangeHandoff(store, a, S, "wsA", now)); // 두 번째 교환
  await bad(exchangeHandoff(store, issue("wsA", "c1"), S, "wsA", now + HANDOFF_TTL_MS)); // 10분 뒤
  await bad(exchangeHandoff(store, issue("wsA", "c1"), S, "wsB", now)); // 다른 워크스페이스
  await bad(exchangeHandoff(store, "ABCDEFGH", S, null, now)); // 없는 코드
  await bad(exchangeHandoff(store, "short", S, null, now));
  assert.equal((await exchangeHandoff(store, issue("wsA", "c2"), S, null, now + HANDOFF_TTL_MS - 1)).contact_id, "c2"); // 10분 안
  console.log("handoff: ok");
}

// key 와 page_slug 가 다른 사이트: 문의 행과 서랍, 푸시는 page_slug 로 간다. page_slug 가 비면 숨긴다
{
  const sk = { ...site("A"), key: "wkey", page_slug: "my-page" };
  const row = buildInbox([cv("x", "A", "2026-11-01T00:00:00Z")], [sk])[0];
  assert.equal(`/c/${row.site_slug}/${row.id}`, "/c/my-page/x");
  assert.equal(buildDrawer([cv("x", "A", "2026-11-01T00:00:00Z")], [sk])[0].slug, "my-page");
  assert.equal(buildInbox([cv("x", "A", "2026-11-01T00:00:00Z")], [{ ...sk, page_slug: null }]).length, 0);
  console.log("inbox page_slug: ok");
}
{
  // 새 문의 시트: 마지막 문의가 30일 이내면 최근, 넘으면 예전. 문의 없는 서비스는 없다
  const { buildNewSheet } = await import("../src/lib/customer-core");
  const n = Date.parse("2026-11-30T00:00:00Z"), day = (k: number) => new Date(n - k * 86400_000).toISOString();
  const r = buildNewSheet([cv("1", "A", day(0)), cv("2", "B", day(0))], [site("A"), site("B"), site("C")],
    new Map([["1", day(60)], ["2", day(90)]]), new Map([["1", day(10)]]), n);
  assert.deepEqual(r.map((x) => [x.site_id, x.recent]), [["A", true], ["B", false]]);
  console.log("new sheet: ok");
}
