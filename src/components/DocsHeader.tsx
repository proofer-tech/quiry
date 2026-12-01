import { t, type Locale } from "@/lib/i18n";
import { MANUAL_INDEX, manualPath } from "@/lib/manual";
import "./docs-header.css";

// 매뉴얼과 약관이 같이 쓰는 머리. 보드 CmpDocsHeader. 매뉴얼은 매뉴얼 이름표와 언어 바꾸기가 더 붙는다
export default function DocsHeader({ L, manualSlug }: { L: Locale; manualSlug?: string }) {
  const other: Locale = L === "ko" ? "en" : "ko";
  return (
    <header className="cdh"><div className="cdh-wrap">
      <span className="brand">
        <a href="/" aria-label={t(L, "landing.nav.home")}><img className="wm" src="/brand/quiry-wordmark.svg" alt="quiry" /></a>
        {manualSlug && <a className="lbl" href={manualPath(L, MANUAL_INDEX)}>{t(L, "manual.title")}</a>}
      </span>
      <span className="acts">
        {manualSlug && <a className="in" href={manualPath(other, manualSlug)} lang={other} hrefLang={other}>{t(other, `settings.language.${other}`)}</a>}
        <a className="in" href="/login">{t(L, "legal.login")}</a>
      </span>
    </div></header>
  );
}
