// 고객 활동 한 줄: 시간순 합치기와 서비스 필터. 깨지면 exit 1.
import assert from "node:assert/strict";
import { byService, mergeActivity } from "../src/lib/lead";
import { filterActivity, parseTab } from "../src/lib/contact-filter";
import type { Activity } from "../src/lib/crm-data";

const a = (at: string, kind: Activity["kind"], svc: Activity["svc"]): Activity => ({ at, kind, svc, text: kind });
const inq = [a("2026-12-01T01:00:00Z", "start", "inquiry"), a("2026-12-03T01:00:00Z", "reply", "inquiry")];
const lnk = [a("2026-12-02T01:00:00Z", "link", "link")], frm = [a("2026-12-04T01:00:00Z", "form", "form")], snd = [a("2026-12-05T01:00:00Z", "notice", "send")];
const all = mergeActivity(inq, lnk, frm, snd);
assert.deepEqual(all.map((x) => x.kind), ["notice", "form", "reply", "link", "start"], "최신 먼저");
assert.equal(byService(all, []).length, 5, "빈 필터는 전체");
assert.deepEqual(byService(all, ["form", "send"]).map((x) => x.svc), ["send", "form"]);
assert.equal(filterActivity(all, parseTab({ sv: "link,inquiry" })).length, 3);
assert.equal(filterActivity(all, parseTab({ sv: "link" }), "sv").length, 5, "skip sv");
console.log("ok");
