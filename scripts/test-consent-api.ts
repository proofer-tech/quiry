// 동의 공개 API 시험: 인증 없음 401, 권한 없음 403, 타 워크스페이스 고객/항목은 못 찾음, 미래 시각 거절, 대량 쓰기, 철회, 상태 none(DB 자리에 메모리 대역). 깨지면 exit 1.
// 실행: npx -y tsx --conditions=react-server scripts/test-consent-api.ts
import assert from "node:assert/strict";
import { authorize, writeConsents, consentStatus, parseRef, type ConsentApiDeps } from "../src/lib/consent-api";

// 인증: 토큰 없음/모르는 토큰 401, 권한 키 없으면 403, 있으면 통과
const tokens: Record<string, { workspaceId: string; keys: Set<string> }> = { good: { workspaceId: "ws-a", keys: new Set(["contact.read"]) } };
const lookup = async (b: string) => tokens[b] ?? null;
assert.deepEqual(await authorize(lookup, null, "contact.read"), { status: 401, error: "unauthorized", message: (await authorize(lookup, null, "contact.read") as { message: string }).message });
assert.equal((await authorize(lookup, "Bearer nope", "contact.read") as { status: number }).status, 401);
assert.equal((await authorize(lookup, "Basic good", "contact.read") as { status: number }).status, 401);
assert.equal((await authorize(lookup, "Bearer good", "contact.edit") as { status: number }).status, 403);
assert.equal("t" in (await authorize(lookup, "Bearer good", "contact.read")), true);

const WS = "ws-a", OTHER = "ws-b", C1 = "11111111-1111-1111-1111-111111111111";
const writes: unknown[][] = [];
const days: string[] = [];
const d: ConsentApiDeps = {
  async contact(ws, ref) { return ws === WS && (ref.external_id === "u1" || ref.contact_id === C1) ? C1 : null; },
  async item(ws, key) { return ws === WS && key === "marketing_email" ? { id: "item1" } : null; },
  async text(_ws, _item, v, day) { days.push(day); return v === null ? "t-latest" : v === "v1" ? "t1" : undefined; },
  async write(ws, actor, action, args) { writes.push([ws, actor, action, args]); return { event_id: writes.length }; },
};
const now = Date.parse("2026-12-16T00:00:00Z");
const base = { external_id: "u1", item: "marketing_email" };

// 동의, 철회, 이관(import + 과거 시각 + 문구 버전)을 한 번에
const r = await writeConsents(d, WS, "acc", [
  { ...base, action: "grant" },
  { contact_id: C1, item: "marketing_email", action: "withdraw", occurred_at: "2026-12-15T00:00:00Z" },
  { ...base, action: "grant", source: "import", occurred_at: "2020-01-01T00:00:00Z", text_version: "v1" },
], { via: "api" }, now);
assert.deepEqual(r.map((x) => x.ok), [true, true, true]);
assert.deepEqual(writes.map((w) => [w[2], (w[3] as { source: string }).source, (w[3] as { text_id: string }).text_id]), [["grant", "api", "t-latest"], ["withdraw", "api", "t-latest"], ["grant", "import", "t1"]]);
assert.equal((writes[0][3] as { contact_id: string }).contact_id, C1);
assert.deepEqual(days, ["2026-12-16", "2026-12-15", "2020-01-01"]); // 기준일 = occurred_at(없으면 지금)의 한국 날짜

// 거절: 미래 시각, 없는 버전, 잘못된 source, 둘 다/둘 다 없는 식별자, 타 워크스페이스
const n = writes.length;
const bad = await writeConsents(d, WS, "acc", [
  { ...base, action: "grant", occurred_at: "2026-12-17T00:00:00Z" },
  { ...base, action: "grant", text_version: "v9" },
  { ...base, action: "grant", source: "operator" },
  { item: "marketing_email", action: "grant" },
  { ...base, contact_id: C1, action: "grant" },
  { ...base, action: "grant", occurred_at: "nope" },
], {}, now);
assert.deepEqual(bad.map((x) => !x.ok && x.error), ["future_time", "version_not_found", "bad_request", "bad_request", "bad_request", "bad_request"]);
const other = await writeConsents(d, OTHER, "acc", [{ ...base, action: "grant" }, { contact_id: C1, item: "marketing_email", action: "grant" }], {}, now);
assert.deepEqual(other.map((x) => !x.ok && x.error), ["contact_not_found", "contact_not_found"]);
assert.equal(writes.length, n); // 거절된 것은 하나도 쓰지 않았다
await assert.rejects(writeConsents(d, WS, "acc", [], {}, now), RangeError);
await assert.rejects(writeConsents(d, WS, "acc", Array(101).fill({}), {}, now), RangeError);

assert.equal(parseRef({}), null);
assert.deepEqual(await consentStatus(d, OTHER, { external_id: "u1" }), { error: "contact_not_found" });
assert.deepEqual(await consentStatus(d, WS, {}), { error: "bad_request" });
assert.deepEqual(await consentStatus(d, WS, { external_id: "u1" }, "nope"), { error: "item_not_found" });
// 발송 거르기: 철회한 고객(granted 집합에 없음)은 잠김 여부와 상관없이 광고, 야간, 개인정보 동의 조건에서 빠진다
const { applyConsent } = await import("../src/lib/send-audience");
const g = { marketing: new Set(["a"]), night: new Set(["a"]), privacy: new Set(["a"]) };
assert.deepEqual(applyConsent(["a", "w"], g, { purpose: "ad", night: true, consentShown: false }).ids, ["a"]);
assert.deepEqual(applyConsent(["a", "w"], g, { purpose: "general", night: false, consentShown: true }).ids, ["a"]);
// 경로, 증빙, 동의한 사람의 IP: meta 의 path, evidence, subject_ip 에 두고, 넣지 않거나 비우면 meta 가 그대로다
const sent = () => (writes.at(-1)![3] as { meta: Record<string, unknown> }).meta;
await writeConsents(d, WS, "acc", [{ ...base, action: "grant" }], { via: "api" }, now);
assert.deepEqual(sent(), { via: "api" });
await writeConsents(d, WS, "acc", [{ ...base, action: "grant", path: "  ", evidence: null, ip: "" }], { via: "api" }, now);
assert.deepEqual(sent(), { via: "api" });
await writeConsents(d, WS, "acc", [{ ...base, action: "withdraw", path: "p".repeat(200), evidence: "e".repeat(1000), ip: " 203.0.113.7 " }], { via: "api" }, now);
assert.deepEqual(sent(), { via: "api", path: "p".repeat(200), evidence: "e".repeat(1000), subject_ip: "203.0.113.7" });
await writeConsents(d, WS, "acc", [{ ...base, action: "grant", ip: "2001:db8::1" }], {}, now);
assert.deepEqual(sent(), { subject_ip: "2001:db8::1" });
// 형식이 틀리거나 긴 값은 그 항목만 거절하고 나머지는 쓴다
const before = writes.length;
const mixed = await writeConsents(d, WS, "acc", [
  { ...base, action: "grant", ip: "999.1.1.1" },
  { ...base, action: "grant", ip: "example.com" },
  { ...base, action: "grant", ip: "203.0.113.7, 10.0.0.1" },
  { ...base, action: "grant", ip: 1 },
  { ...base, action: "grant", path: "p".repeat(201) },
  { ...base, action: "grant", evidence: "e".repeat(1001) },
  { ...base, action: "grant", path: {} },
  { ...base, action: "grant" },
], {}, now);
assert.deepEqual(mixed.map((x) => (x.ok ? "ok" : x.error)), [...Array(7).fill("bad_request"), "ok"]);
assert.equal(writes.length, before + 1);
console.log("consent api ok");
