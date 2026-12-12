// 실행: npx -y tsx scripts/test-reply-notify-pref.ts
// 답변 알림은 고객의 "메일 받기", "문자 받기"(contacts.send_mail_off_at, send_sms_off_at) 값을 읽지 않는다.
// 대상은 contact_identities.notify 와 답변 알림 설정(channels)뿐이다. DB 없이 소스로 확인한다.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const strip = (f: string) => readFileSync(f, "utf8").replace(/^\s*\/\/.*$/gm, "");
for (const f of ["src/lib/notify/contact.ts", "src/lib/notify/off.ts", "src/lib/notify/adapters/email.ts", "src/lib/notify/adapters/sms.ts", "src/lib/send-deliver.ts"]) {
  assert.ok(!/send_mail_off|send_sms_off|setMailPref|mailOff|smsOff|getMailPref/.test(strip(f)), `${f} 가 고객의 메일 받기 값을 읽는다`);
}
// 발송 대상은 설정이 켠 채널만 거친다(꺼져 있으면 plans 가 비어 no_target)
const c = strip("src/lib/notify/contact.ts");
assert.match(c, /s\.contact\.channels\.includes\(kind\)/);
assert.match(c, /result: "no_target"/);
console.log("ok");
