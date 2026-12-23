// Business 기능 게이트(티켓 79a236d2): 기능별 Free 거부, Business 허용, 문자 플래그. 표와 마이그레이션 패리티는 test-plan-table.ts 가 맡는다.
import { hasFeature, planLimit } from "../src/lib/plan-table";
import { hideBrandOf, hideBrandDenied, skipScreenOf, skipScreenDenied } from "../src/lib/brand";
import { smsGate, smsKindOf } from "../src/lib/sms-gate";
import { applyTerm } from "../src/lib/term-settings";

let bad = 0;
const ok = (c: boolean, m: string) => { if (!c) { bad++; console.error("FAIL", m); } else console.log("ok  ", m); };

const free = { plan: "free" }, biz = { plan: "business" }, partner = { plan: "partner" };
for (const k of ["hide_brand", "link_no_interstitial", "consent_notice_mail", "sms", "lms", "alimtalk", "bulk_export"]) {
  ok(!hasFeature(free, k) && hasFeature(biz, k) && hasFeature(partner, k), `${k}: Free 거부, Business 허용, Partner 허용`);
}
ok(!hasFeature(free, "send_senders") && !hasFeature(biz, "send_senders") && hasFeature(partner, "send_senders"), "이 티켓 밖의 기능(send_senders)은 Partner 전용 그대로");
ok(hasFeature({ plan: "free", plan_override: { features: { sms: true } } }, "sms"), "plan_override true 가 Free 를 연다");
ok(!hasFeature({ plan: "business", plan_override: { features: { sms: false } } }, "sms"), "plan_override false 가 Business 를 닫는다");

ok(!hideBrandOf({ ...free, hide_brand: true }) && hideBrandOf({ ...biz, hide_brand: true }) && !hideBrandOf({ ...biz, hide_brand: false }), "quiry 표시 끄기: Free 는 저장값이 있어도 표시, Business 는 끈다");
ok(hideBrandDenied(free, true) && !hideBrandDenied(biz, true) && !hideBrandDenied(free, false), "hide_brand 저장 검증");
ok(!skipScreenOf(free, { skip_screen: true }) && skipScreenOf(biz, { skip_screen: true }) && !skipScreenOf(biz, { skip_screen: false }), "이동 화면 건너뛰기");
ok(skipScreenDenied(free, true) && !skipScreenDenied(biz, true), "이동 화면 저장 검증");

const t0 = applyTerm({}, free, { autoNotice: true }, "a", new Date());
const t1 = applyTerm({}, biz, { autoNotice: true, showQuiry: false }, "a", new Date());
ok(!t0.ok && t1.ok, "Free 는 자동 통지 켜기 거절, Business 는 허용");

ok(planLimit(free, "send_domain_limit") === 1 && planLimit(biz, "send_domain_limit") === null && planLimit(partner, "send_domain_limit") === null, "발송 도메인 한도: Free 1, Business 와 Partner 무제한");
ok(planLimit({ plan: "free", plan_override: { send_domain_limit: 3 } }, "send_domain_limit") === 3, "plan_override 가 도메인 한도를 덮는다");

const on = { SMS_SEND_ENABLED: "1" };
ok(smsGate(free, "sms", on) === "plan", "문자: Free 는 플래그가 켜져도 plan 거부");
ok(smsGate(biz, "sms", {}) === "flag_off" && smsGate(biz, "lms", on) === null, "문자: Business 는 플래그가 꺼지면 막고 켜지면 통과");
ok(smsKindOf(90) === "sms" && smsKindOf(91) === "lms", "90바이트 초과는 lms");
// 개별팩(847a3528)
const formOnly = { plan: "free", app_packs: ["form"] }, linkOnly = { plan: "free", app_packs: ["link"] };
ok(planLimit(formOnly, "form_limit") === null && planLimit(formOnly, "contact_limit") === 100000 && planLimit(formOnly, "workspace_limit") === 1 && !hasFeature(formOnly, "bulk_export"), "form 개별팩만: 설문 무제한, 연락처 10만, 워크스페이스 1, 전체 내려받기 없음");
ok(planLimit(linkOnly, "form_limit") === 1 && planLimit(linkOnly, "webhook_limit") === 1 && planLimit(linkOnly, "attach_gb") === 1, "link 개별팩은 form_limit, 웹훅, 첨부를 풀지 않는다");
ok(hasFeature(linkOnly, "link_no_interstitial") && !hasFeature(linkOnly, "hide_brand_form") && !hasFeature(linkOnly, "sms") && !hasFeature(linkOnly, "hide_brand"), "link 개별팩: link_no_interstitial 만");
ok(hasFeature(formOnly, "hide_brand_form") && !hasFeature(formOnly, "hide_brand_chat") && !hasFeature(formOnly, "consent_notice_mail"), "form 개별팩: form 의 hide_brand 만");
ok(hasFeature({ plan: "free", app_packs: ["send"] }, "alimtalk") && hasFeature({ plan: "free", app_packs: ["chat"] }, "chat_reply_sms") && !hasFeature({ plan: "free", app_packs: ["chat"] }, "sms"), "문자는 send, 답변 알림 문자는 chat");
ok(planLimit(free, "contact_limit") === 1000 && planLimit({ plan: "free", app_packs: [] }, "contact_limit") === 1000, "개별팩이 없으면 Free 그대로");
ok(planLimit({ plan: "free", app_packs: ["form"], plan_override: { contact_limit: 5 } }, "contact_limit") === 5, "plan_override 가 개별팩보다 먼저");
for (const k of ["hide_brand", "hide_brand_chat", "hide_brand_send", "hide_brand_form", "hide_brand_term", "link_no_interstitial", "consent_notice_mail", "sms", "lms", "alimtalk", "chat_reply_sms", "bulk_export"]) ok(hasFeature(biz, k) && hasFeature(partner, k), `${k}: business, partner 열림`);
process.exit(bad ? 1 : 0);
