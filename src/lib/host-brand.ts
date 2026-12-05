import { LINK_HOST } from "@/lib/base-url";
import { t, type Locale } from "@/lib/i18n";

// 세 호스트가 같이 쓰는 화면(/login, 404)의 제목 브랜드: 요청 호스트로 고른다(robots 와 같은 판정)
export function hostBrand(host: string | null, locale: Locale): string {
  const h = host ?? "";
  return t(locale, LINK_HOST.test(h) ? "common.brand.link" : /^form\./i.test(h) ? "common.brand.form" : "common.app.title");
}
// 호스트 브랜드를 붙인 절대 제목(루트 템플릿 '%s | quiry' 를 타지 않는다)
export const hostTitle = (name: string, host: string | null, locale: Locale) => ({ absolute: `${name} - ${hostBrand(host, locale)}` });
