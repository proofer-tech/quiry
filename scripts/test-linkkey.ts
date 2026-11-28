// 알림 링크 열쇠 시험(DB 불필요). 실행: npx -y tsx --conditions=react-server scripts/test-linkkey.ts
import assert from "node:assert/strict";
process.env.QUIRY_LINK_SECRET = "test-secret";
process.env.SUPABASE_URL ??= "http://localhost"; process.env.SUPABASE_SECRET_KEY ??= "x";
const { signLinkKey, parseLinkKey, LINK_KEY_TTL_MS } = await import("../src/lib/linkkey");
const { openByLinkKey } = await import("../src/lib/widget");

const base = { ws: "w1", conv: "c1", contact: "p1", kind: "email", value: "a@b.co" };
const now = Date.now();
const key = signLinkKey(base, now);
const k = parseLinkKey(key)!;
assert.deepEqual([k.ws, k.conv, k.contact, k.kind, k.value, k.exp - k.iat], ["w1", "c1", "p1", "email", "a@b.co", LINK_KEY_TTL_MS]);
const [body, sig] = key.split(".");
const forged = Buffer.from(JSON.stringify(["w1", "c1", "p2", "email", "a@b.co", now, now + 1e12])).toString("base64url");
assert.equal(parseLinkKey(`${forged}.${sig}`), null, "내용을 바꾼 열쇠는 거부");
assert.equal(parseLinkKey(`${body}.${sig.slice(0, -2)}AA`), null, "서명이 틀린 열쇠는 거부");
assert.equal(parseLinkKey(signLinkKey(base, now, "other-secret")), null, "다른 비밀로 서명한 열쇠는 거부");
assert.equal(parseLinkKey("garbage"), null);

// 서버 동작: 다른 문의 id, 다른 워크스페이스는 DB 에 가기 전에 invalid
const v = { workspace: { id: "w1" }, deviceId: "d", contactId: "x" } as never;
assert.equal((await openByLinkKey(v, "c2", key)).status, "invalid", "다른 문의 id");
assert.equal((await openByLinkKey({ workspace: { id: "w2" }, deviceId: "d", contactId: "x" } as never, "c1", key)).status, "invalid", "다른 워크스페이스");
assert.equal((await openByLinkKey(v, "c1", `${forged}.${sig}`)).status, "invalid", "위조");
console.log("linkkey ok");
