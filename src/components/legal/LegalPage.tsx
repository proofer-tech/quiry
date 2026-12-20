import DocsHeader from "@/components/DocsHeader";
import SiteFooter from "@/components/SiteFooter";
import type { Metadata } from "next";
import { t, type Locale } from "@/lib/i18n";
import { DOCS, QUIRY_LEGAL_ITEMS, type LegalDoc } from "@/lib/legal";
import { baseUrl, termBaseUrl } from "@/lib/base-url";
import LegalEmbed from "./LegalEmbed";
import { shareMeta } from "@/lib/seo";
import "./legal.css";

// 정책 페이지 공통 틀(시안 Legal). 본문은 term.quiry.me/proofer/<항목>?embed=inline iframe 이고 DB 를 읽지 않는다.
// 본문은 한국어만 있고, 영어 화면에서는 그 사실을 한 줄로 알린다.
// 한 주소는 한 언어만 낸다: /privacy 는 ko, /en/privacy 는 en (쿠키와 Accept-Language 는 보지 않는다)
const ORIGIN = "https://quiry.me";
const lp = (path: string, L: Locale) => (L === "en" ? "/en" + path : path);

export async function legalMetadata(doc: LegalDoc, L: Locale): Promise<Metadata> {
  const d = DOCS.find((x) => x.key === doc)!;
  const title = t(L, "legal.meta.title", { doc: t(L, d.titleKey) }), description = t(L, d.descKey);
  const url = ORIGIN + lp(d.path, L);
  return {
    title: { absolute: title }, description,
    alternates: { canonical: url, languages: { ko: ORIGIN + d.path, en: ORIGIN + lp(d.path, "en"), "x-default": ORIGIN + d.path } },
    ...shareMeta(L, title, description, url), robots: { index: true, follow: true },
  };
}

// ?v= 는 판 version 이면 그대로, YYYY-MM-DD 면 공개 API 의 판 목록에서 게시일(posted_on), 없으면 시행일(effective_on)이 같은 판의 version 으로 바꾼다.
// 둘 다 없거나 API 가 실패하면 현재 판. 게시일이 우선이고 같은 날짜가 여러 판이면 시행일이 늦은 판을 고른다.
type Ver = { version: string; effective_on: string; posted_on: string };
async function resolveVersion(itemId: string, v?: string) {
  if (!v) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  try {
    const r = await fetch(`${baseUrl()}/api/v1/terms/${itemId}`, { next: { revalidate: 60 } });
    if (!r.ok) return undefined;
    const j = (await r.json()) as { current: Ver | null; upcoming: Ver[]; previous: Ver[] };
    const all = [...(j.current ? [j.current] : []), ...j.upcoming, ...j.previous];
    const pick = (k: "posted_on" | "effective_on") => all.filter((e) => e[k] === v).sort((a, b) => b.effective_on.localeCompare(a.effective_on))[0];
    return (pick("posted_on") ?? pick("effective_on"))?.version;
  } catch { return undefined; }
}

export default async function LegalPage({ doc, v, L = "ko" }: { doc: LegalDoc; v?: string; L?: Locale }) {
  const origin = termBaseUrl();
  const itemUrl = `${origin}/proofer/${QUIRY_LEGAL_ITEMS[doc]}`;
  const ver = await resolveVersion(QUIRY_LEGAL_ITEMS[doc], v);
  const pub = ver ? `${itemUrl}/${encodeURIComponent(ver)}` : itemUrl;
  const title = t(L, DOCS.find((d) => d.key === doc)!.titleKey);
  return (
    <div className="lg">
      <DocsHeader L={L} />
      <div className="wrap">
        <div className="hd">
          {L === "en" && <p className="note draft">{t(L, "legal.koOnly")}</p>}
          <p className="eb">{t(L, "legal.eyebrow")}</p>
          <h1>{title}</h1>
          <div className="meta"><a href={pub} target="_blank" rel="noopener noreferrer">{t(L, "legal.openPublic")}</a></div>
          <nav className="tabs" aria-label={t(L, "legal.tabs")}>
            {DOCS.map((d) => <a key={d.key} href={lp(d.path, L)} aria-current={d.key === doc ? "page" : undefined}>{t(L, d.titleKey)}</a>)}
          </nav>
        </div>
        <div style={{ padding: "32px 0 120px" }}>
          <LegalEmbed origin={new URL(origin).origin} src={`${pub}?embed=inline`} title={title} />
        </div>
      </div>
      <SiteFooter L={L} maxw={1120} pad={40} />
    </div>
  );
}
