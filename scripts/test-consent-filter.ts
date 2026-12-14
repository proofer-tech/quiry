// 고객 목록 동의 필터 조건 변환(parseConsent, consentParams)과 판정(consentMatch). 깨지면 exit 1.
import assert from "node:assert/strict";
import { parseConsent, consentParams, consentState, consentMatch, CHANNEL_OF, type ConsentCond } from "../src/lib/consent-filter";

const I = "11111111-1111-1111-1111-111111111111", S = "22222222-2222-2222-2222-222222222222";
assert.equal(parseConsent({}), undefined);
assert.equal(parseConsent({ ci: "x" }), undefined, "uuid 가 아니면 조건 없음");
assert.equal(parseConsent({ cst: "granted" }), undefined, "항목 없이는 조건 없음");
const c = parseConsent({ ci: I, cch: ["mail", "fax"], cst: ["granted", "bad", "withdrawn"], csite: S, cver: "20261201-1" })!;
assert.deepEqual(c, { item: I, channels: ["mail"], statuses: ["granted", "withdrawn"], site: S, version: "20261201-1" });
assert.equal(parseConsent({ ci: [I, "x"] })?.item, I);
assert.deepEqual(consentParams(c), { ci: [I], cch: ["mail"], cst: ["granted", "withdrawn"], csite: [S], cver: ["20261201-1"] });
assert.deepEqual(parseConsent(consentParams(c)), c, "왕복");
assert.deepEqual(consentParams(undefined).ci, []);

assert.equal(consentState(undefined, "t2"), "none");
assert.equal(consentState({ status: "withdrawn", text_id: "t2" }, "t2"), "withdrawn");
assert.equal(consentState({ status: "granted", text_id: "t1" }, "t2"), "reconfirm");
assert.equal(consentState({ status: "granted", text_id: "t2" }, "t2"), "granted");
assert.equal(consentState({ status: "granted", text_id: null }, null), "granted");
assert.equal(CHANNEL_OF.marketing_email, "mail");

const rows: Record<string, { status: "granted" | "withdrawn"; text_id: string | null }> = { a: { status: "granted", text_id: "t2" }, b: { status: "granted", text_id: "t1" }, d: { status: "withdrawn", text_id: "t1" } };
const f = (ch: "mail" | "sms" | null) => ({ channelOfItem: ch, latestTextId: "t2", versionOfText: new Map([["t1", "v1"], ["t2", "v2"]]), rowOf: (id: string) => rows[id] });
const m = (cond: Partial<ConsentCond>, id: string, sites = [S], ch: "mail" | "sms" | null = "mail") => consentMatch({ item: I, channels: [], statuses: [], ...cond }, f(ch), { id, sites });
const pick = (cond: Partial<ConsentCond>) => ["a", "b", "c", "d"].filter((id) => m(cond, id));
assert.deepEqual(pick({ statuses: ["granted"] }), ["a"]);
assert.deepEqual(pick({ statuses: ["reconfirm"] }), ["b"]);
assert.deepEqual(pick({ statuses: ["none", "withdrawn"] }), ["c", "d"]);
assert.deepEqual(pick({ version: "v1" }), ["b", "d"]);
assert.equal(m({ channels: ["sms"] }, "a"), false, "채널이 다른 항목");
assert.equal(m({ channels: ["mail"] }, "a", [S], null), false, "채널 없는 항목");
assert.equal(m({ site: S }, "a", []), false);
assert.equal(m({}, "c"), true, "상태를 안 고르면 항목만 본다");
console.log("ok");
