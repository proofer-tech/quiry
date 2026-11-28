import { DEFAULT_LOCALE, isLocale, pickLocale, type Locale } from "./i18n";

// 언어를 정하는 규칙 한 곳(콘솔, 위젯, 고객 메일과 문자, 멤버 메일). 서버와 클라이언트 모두 쓴다.
export type WidgetLocaleSetting = "ko" | "en" | "auto";

export const widgetSetting = (settings: unknown): WidgetLocaleSetting => {
  const v = (settings as { widget_locale?: unknown } | null)?.widget_locale;
  return v === "en" || v === "auto" ? v : "ko";
};

/** 콘솔: 계정에 저장한 언어. 없거나 이상하면 ko */
export const accountLocale = (v: unknown): Locale => (isLocale(v) ? v : DEFAULT_LOCALE);

/** 로그인 전 화면: Accept-Language */
export const anonLocale = (acceptLanguage: string | null | undefined): Locale => pickLocale(acceptLanguage);

/** 위젯: 설정이 auto 면 방문자 브라우저 언어(navigator.language) */
export function widgetLocale(settings: unknown, visitorLang: string | null | undefined): Locale {
  const s = widgetSetting(settings);
  return s === "auto" ? pickLocale(visitorLang) : s;
}

/** 고객에게 가는 메일과 문자: 연락처에 저장한 언어, 없으면 워크스페이스 설정(auto 는 ko) */
export function customerLocale(contactLocale: unknown, settings: unknown): Locale {
  if (isLocale(contactLocale)) return contactLocale;
  const s = widgetSetting(settings);
  return s === "auto" ? DEFAULT_LOCALE : s;
}

/** 멤버에게 가는 메일, 웹 푸시, 초대 메일(초대한 사람의 언어): 받는 계정의 언어 */
export const memberLocale = accountLocale;
