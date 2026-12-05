import { t, type Locale } from "@/lib/i18n";
import "./link.css";

// 짧은 링크 줄(시안 CmpShortLink). 설문 공유 창에 쓴다. 이름과 클릭 수는 link 에서 그때그때 읽은 값
export default function ShortLink({ short, name, clicks, href, locale }: { short: string; name?: string; clicks: number; href: string; locale: Locale }) {
  return (
    <div className="qlk-short">
      <span className="qlk-short-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></svg></span>
      <b className="qlk-short-t" title={name}>{short.replace(/^https?:\/\//, "")}</b>
      <a href={href} target="_blank" rel="noopener">{t(locale, "link.share.stats", { n: clicks.toLocaleString(locale === "en" ? "en-US" : "ko-KR") })}</a>
    </div>
  );
}
