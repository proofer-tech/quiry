// 웹훅 이벤트를 앱별로 묶고 거르는 규칙. 깨지면 exit 1.
import assert from "node:assert/strict";
import { appOfEvent, eventsByApp, hasSiteScoped, toggleEvent, visibleWebhookApps, WEBHOOK_APPS, FORM_EVENTS } from "../src/lib/webhook-events";

const keys = (s: Record<string, unknown>) => visibleWebhookApps(s).map((a) => a.app);
assert.deepEqual(keys({}), ["inquiry", "lead", "form"]); // 기본: 폼 켜짐, 센드 꺼짐
assert.deepEqual(keys({ services: { form: false, send: true } }), ["inquiry", "lead", "send"]);
assert.ok(!WEBHOOK_APPS.some((a) => (a.app as string) === "link")); // 링크 이벤트는 만들지 않는다
assert.equal(appOfEvent("form.locked"), "form"); assert.equal(appOfEvent("send.sent"), "send"); assert.equal(appOfEvent("x"), null);
// 저장된 이벤트는 앱별로 묶인다(꺼 둔 앱의 것도 데이터는 유지해 보여 준다)
assert.deepEqual(eventsByApp(["message.from_contact", "form.deleted", "send.sent"]).map((g) => g.app), ["inquiry", "form", "send"]);
assert.deepEqual(eventsByApp([]), []);
assert.ok(hasSiteScoped(["conversation.opened"]) && hasSiteScoped(["form.created"]) && !hasSiteScoped(["send.sent", "contact.attributed"]));
// 폼 항목은 묶음 이벤트를 함께 켜고 끈다
const form = WEBHOOK_APPS.find((a) => a.app === "form")!.events[0];
assert.deepEqual([...toggleEvent(["send.sent"], form, true)].sort(), ["send.sent", ...FORM_EVENTS].sort());
assert.deepEqual(toggleEvent(["send.sent", ...FORM_EVENTS], form, false), ["send.sent"]);
console.log("webhook-events ok");
