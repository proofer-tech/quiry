import { t, type Locale } from "@/lib/i18n";
import { privacyOn, termsOn } from "@/lib/legal-data-public";
import "./site-footer.css";

// 사이트 바닥(회사 정보와 약관 링크). 보드 CmpSiteFooter 하나를 랜딩, 채널톡, 매뉴얼, 약관이 같이 쓴다
export default async function SiteFooter({ L, maxw = 1320, pad = 60, line = true, switchTo, links, base = "" }: {base?: string; links?: { href: string; label: string }[]; L: Locale; switchTo?: boolean; maxw?: number; pad?: number; line?: boolean }) {
  const [tOn, pOn] = await Promise.all([termsOn(), privacyOn()]);
  const T = (k: string) => t(L, `landing.foot.${k}`);
  return (
    <footer className={line ? "csf" : "csf noline"}>
      <div className="csf-wrap" style={{ maxWidth: maxw, ["--pad" as string]: `${pad}px` }}>
        <div>
          <img className="wm" src="/brand/quiry-wordmark.svg" alt="quiry" />
          <div className="co"><a className="nw co-link" href="https://proofer.tech" target="_blank" rel="noopener">{T("co")}</a> · <span className="nw">{T("ceo")}</span> · <span className="nw">{T("biz")}</span><br />{T("addr")}</div>
        </div>
        <nav aria-label={T("menu")}>
          <a href={`${base}${L === "en" ? "/en/docs" : "/docs"}`}>{T("docs")}</a>
          {tOn && <a href={`${base}${L === "en" ? "/en/terms" : "/terms"}`}>{t(L, "legal.doc.terms")}</a>}
          {pOn && <a href={`${base}${L === "en" ? "/en/privacy" : "/privacy"}`}><b className="pv">{t(L, "legal.doc.privacy")}</b></a>}
          {links?.map((l) => <a key={l.href} href={l.href}>{l.label}</a>)}
          {switchTo && <a href={L === "en" ? "/" : "/en"} hrefLang={L === "en" ? "ko" : "en"} lang={L === "en" ? "ko" : "en"}>{L === "en" ? "한국어" : "English"}</a>}
          <a href="https://proofer.tech" target="_blank" rel="noopener">proofer.tech</a>
        </nav>
      </div>
    </footer>
  );
}
