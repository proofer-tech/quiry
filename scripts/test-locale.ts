// 로케일 고르기 시험(DB 불필요). 실행: npx -y tsx scripts/test-locale.ts
import assert from "node:assert/strict";
import { accountLocale, anonLocale, customerLocale, memberLocale, widgetLocale } from "../src/lib/locale";
import { INTL_LOCALE } from "../src/lib/i18n";

// 콘솔: 저장한 값, 없으면 ko. 로그인 전은 Accept-Language
assert.equal(accountLocale("en"), "en"); assert.equal(accountLocale(null), "ko"); assert.equal(accountLocale("fr"), "ko");
assert.equal(anonLocale("ko-KR,ko;q=0.9"), "ko"); assert.equal(anonLocale("en-US,en"), "en"); assert.equal(anonLocale(null), "en");
// 위젯: ko, en 은 고정, auto 는 방문자 언어. 설정이 없으면 ko
assert.equal(widgetLocale({}, "en-US"), "ko");
assert.equal(widgetLocale({ widget_locale: "en" }, "ko-KR"), "en");
assert.equal(widgetLocale({ widget_locale: "auto" }, "ko-KR"), "ko");
assert.equal(widgetLocale({ widget_locale: "auto" }, "ja-JP"), "en");
assert.equal(widgetLocale({ widget_locale: "bad" }, "en"), "ko");
// 고객 메일과 문자: 연락처 언어 우선, 없으면 워크스페이스 설정, auto 는 ko
assert.equal(customerLocale("en", { widget_locale: "ko" }), "en");
assert.equal(customerLocale(null, { widget_locale: "en" }), "en");
assert.equal(customerLocale(null, { widget_locale: "auto" }), "ko");
assert.equal(customerLocale(undefined, null), "ko");
// 멤버 메일: 받는 계정의 언어
assert.equal(memberLocale("en"), "en"); assert.equal(memberLocale(undefined), "ko");
assert.deepEqual(INTL_LOCALE, { ko: "ko-KR", en: "en-US" });
console.log("locale ok");
