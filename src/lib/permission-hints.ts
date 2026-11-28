import { ko, t, type Locale } from "./i18n";

// 권한 이름과 설명(보드 SettingsTokens, SettingsMembers의 .tip 문구). 토큰 화면과 권한 그룹 화면이 함께 쓴다.
// 권한 키의 점을 밑줄로 바꾼 것이 사전 키다(settings.permissions.<key>.label / .hint). 사전에 없는 키는 fallback 을 쓴다.
const dictKey = (key: string, part: "label" | "hint") => `settings.permissions.${key.replace(/\./g, "_")}.${part}`;

// DB 에 한국어로 시드된 permissions.description 대신 보여 줄 이름
export function permLabel(locale: Locale, key: string, fallback: string): string {
  const k = dictKey(key, "label");
  return k in ko ? t(locale, k) : fallback;
}

export function permHint(locale: Locale, key: string): string | undefined {
  const k = dictKey(key, "hint");
  return k in ko ? t(locale, k) : undefined;
}
