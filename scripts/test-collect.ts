// 코어 수집 시험: collect 호출만으로 lead 가 생기고 identify 값, 귀속, 방문이 조회되는지 확인한다(DB 자리에 메모리 대역). 깨지면 exit 1.
// 실행: NODE_OPTIONS=--conditions=react-server npx -y tsx scripts/test-collect.ts
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { allow, runCollect, type CollectDeps } from "../src/lib/collect";

const contacts = new Map<string, { external?: string; email?: string | null; name?: string | null; qlk: unknown[]; visits: { url: string; referrer: string | null; at: string }[] }>();
const byKey = new Map<string, string>();
const d: CollectDeps = {
  async visitor(key) { // 같은 익명 키는 같은 lead
    if (!byKey.has(key)) { const id = `c${contacts.size + 1}`; byKey.set(key, id); contacts.set(id, { qlk: [], visits: [] }); }
    return { deviceId: `dev-${byKey.get(key)}`, contactId: byKey.get(key)! };
  },
  async identify(dev, u) { const id = dev.replace("dev-", ""); Object.assign(contacts.get(id)!, { external: u.id, email: u.email, name: u.name }); return id; },
  async attribute(id, qlk) { contacts.get(id)!.qlk.push(qlk); },
  async visit(id, row) { contacts.get(id)!.visits.push(row); },
  async consent(id, item, on, source, meta) { consents.push([id, item, on, source, meta.signed]); return item != "nope"; },
};
const consents: unknown[][] = [];
const secret = "s3cret", ctx = { wsId: "ws1", secret, allowed: ["https://shop.example.com", "https://*.example.org"] };
const O = "https://shop.example.com", K = "anonkey0123456789abcdef";
const hash = (id: string) => createHmac("sha256", secret).update(id).digest("hex");
const now = Date.parse("2026-12-13T12:00:00Z");

assert.equal(await runCollect(d, ctx, O, { v: K, t: "visit", url: "https://shop.example.com/a", referrer: "https://google.com/" }, now), true);
assert.equal(contacts.size, 1); // lead 생김
assert.equal(await runCollect(d, ctx, O, { v: K, t: "attrib", qlk: "AbCdEf123456,ZyXwVu987654" }, now), true);
assert.equal(await runCollect(d, ctx, O, { v: K, t: "identify", user: { id: "u1", email: "A@B.com", name: "홍", hash: hash("u1") } }, now), true);
const c = contacts.get("c1")!;
assert.deepEqual([c.external, c.email, c.name], ["u1", "a@b.com", "홍"]);
assert.deepEqual(c.qlk, ["AbCdEf123456,ZyXwVu987654"]);
assert.deepEqual(c.visits, [{ url: "https://shop.example.com/a", referrer: "https://google.com/", at: "2026-12-13T12:00:00.000Z" }]);
assert.equal(contacts.size, 1); // identify 후에도 같은 lead

// 거부: 서명 틀림, Origin 없음/불일치, 키 모양, 알 수 없는 t, 잘못된 url
assert.equal(await runCollect(d, ctx, O, { v: K, t: "identify", user: { id: "u2", hash: "bad" } }, now), false);
assert.equal(await runCollect(d, ctx, null, { v: K, t: "visit", url: "https://x.com" }, now), false);
assert.equal(await runCollect(d, ctx, "https://evil.com", { v: K, t: "visit", url: "https://x.com" }, now), false);
assert.equal(await runCollect(d, ctx, "https://a.example.org", { v: "short", t: "visit", url: "https://x.com" }, now), false);
assert.equal(await runCollect(d, ctx, O, { v: K, t: "nope" }, now), false);
assert.equal(await runCollect(d, ctx, O, { v: K, t: "visit", url: "javascript:alert(1)" }, now), false);
assert.equal(contacts.size, 1);
// 와일드카드 허용 도메인
assert.equal(await runCollect(d, ctx, "https://a.example.org", { v: "otherkey0123456789ab", t: "visit", url: "https://a.example.org/" }, now), true);
// 속도 제한: 같은 키 1분 30건
const k2 = "ratekey0123456789abcd";
let ok = 0; for (let i = 0; i < 40; i++) if (allow(`r:${k2}`, now)) ok++;
assert.equal(ok, 30);
assert.equal(allow(`r:${k2}`, now + 61_000), true);
// 동의 체크: 켜면 grant, 끄면 철회, source 는 api 기본·embed. 코어는 키를 a 로 보낸다
// 동의: 서명 없으면 익명 방문자(visitor, signed=false), 서명된 회원이면 정식 source(api 기본·embed, signed=true), 틀린 서명은 기록 안 함. 코어는 키를 a 로 보낸다
assert.equal(await runCollect(d, ctx, O, { a: K, t: "consent", item: "privacy", on: true }, now), true);
assert.equal(await runCollect(d, ctx, O, { v: K, t: "consent", item: "privacy", on: false, user: { id: "u1", hash: hash("u1") } }, now), true);
assert.equal(await runCollect(d, ctx, O, { v: K, t: "consent", item: "privacy", on: true, s: "embed", user: { id: "u1", hash: hash("u1") } }, now), true);
assert.equal(await runCollect(d, ctx, O, { v: K, t: "consent", item: "privacy", on: true, user: { id: "u1", hash: "bad" } }, now), false);
assert.deepEqual(consents, [["c1", "privacy", true, "visitor", false], ["c1", "privacy", false, "api", true], ["c1", "privacy", true, "embed", true]]);
assert.equal(await runCollect(d, ctx, O, { v: K, t: "consent", item: "privacy", on: "yes" }, now), false);
assert.equal(await runCollect(d, ctx, "https://evil.com", { v: K, t: "consent", item: "privacy", on: true }, now), false);
assert.equal(consents.length, 3);
console.log("collect ok");

// 담아 둔 방문과 유입은 행동 요청(batch, identify)에 실려 한꺼번에 온다
{
  const K2 = "batchkey0123456789abcdef";
  const vq = [["https://shop.example.com/a", "", now - 5000], ["https://shop.example.com/b", "https://google.com/", now - 1000], ["javascript:x", "", now]];
  assert.equal(await runCollect(d, ctx, O, { a: K2, t: "batch", vq, qlk: "AbCdEf123456,ZyXwVu987654" }, now), true);
  const b = contacts.get(byKey.get(K2)!)!;
  assert.deepEqual(b.visits.map((x) => x.url), ["https://shop.example.com/a", "https://shop.example.com/b"]); // http 가 아닌 주소는 버린다
  assert.equal(b.qlk.length, 1);
  const big = Array.from({ length: 80 }, (_, i) => [`https://shop.example.com/p${i}`, "", now]);
  assert.equal(await runCollect(d, ctx, O, { a: K2, t: "batch", vq: big }, now), true);
  assert.equal(b.visits.length, 2 + 50); // 최대 50건
  assert.equal(await runCollect(d, ctx, O, { a: K2, t: "identify", vq: [["https://shop.example.com/c", "", now]], user: { id: "u9", hash: hash("u9") } }, now), true);
  assert.equal(b.visits.at(-1)!.url, "https://shop.example.com/c"); // identify 요청에도 실린다
  assert.equal(await runCollect(d, ctx, "https://evil.example.net", { a: K2, t: "batch", vq }, now), false); // 허용 도메인이 아니면 안 받는다
  console.log("PASS batch");
}
