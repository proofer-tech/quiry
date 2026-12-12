import assert from "node:assert/strict";
import { cleanFormDefaults, cleanSendSettings, readFormDefaults } from "../src/lib/app-settings";

// 폼 기본값: 모르는 값과 빈 값은 버린다. 저장한 값을 다시 읽으면 같다
assert.deepEqual(readFormDefaults(null), {});
assert.deepEqual(readFormDefaults({ form_defaults: { header_source: "form", done_message: "  " } }), {});
const f = cleanFormDefaults({ header_source: "workspace", done_message: ` ${"가".repeat(400)} `, junk: 1 });
assert.equal(f.header_source, "workspace");
assert.equal(f.done_message?.length, 300);
assert.deepEqual(readFormDefaults({ form_defaults: f }), f);

// 센드 설정: 들어온 키만 다룬다
assert.deepEqual(cleanSendSettings({}), {});
assert.deepEqual(cleanSendSettings({ unsub_text: " 그만 받기 " }), { unsub_text: "그만 받기" });
assert.equal(cleanSendSettings({ reply_to: "bad" }).reply_to, "");
assert.equal(cleanSendSettings({ reply_to: "a@b.co" }).reply_to, "a@b.co");
assert.equal(cleanSendSettings({ sms_free: "080-500-4721" }).sms_free, "080-500-4721");
assert.equal(cleanSendSettings({ sms_free: "abc" }).sms_free, "");
// 번호: 형식 밖과 중복은 버리고, 기본은 정확히 하나
const n = cleanSendSettings({ sms_numbers: [{ number: "02-6953-0710" }, { number: "x" }, { number: "02-6953-0710", default: true }, { number: "010-4821-0093", default: true }, { number: "010-1111-2222", default: true }] }).sms_numbers!;
assert.deepEqual(n.map((x) => x.number), ["02-6953-0710", "010-4821-0093", "010-1111-2222"]);
assert.deepEqual(n.map((x) => !!x.default), [false, true, false]);
assert.equal(cleanSendSettings({ sms_numbers: [{ number: "02-6953-0710" }] }).sms_numbers![0].default, true);
assert.deepEqual(cleanSendSettings({ sms_numbers: "no" }).sms_numbers, []);
console.log("app-settings ok");
