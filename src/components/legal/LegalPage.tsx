import DocsHeader from "@/components/DocsHeader";
import SiteFooter from "@/components/SiteFooter";
import type { Metadata } from "next";
import { t, type Locale } from "@/lib/i18n";
import { DOCS, QUIRY_LEGAL_ITEMS, type LegalDoc } from "@/lib/legal";
import { termBaseUrl } from "@/lib/base-url";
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

// ?v= 는 판 version 이면 그대로, YYYY-MM-DD 면 공개 페이지의 판 목록(시행일)에서 찾아 version 으로 바꾼다. 못 찾으면 현재 판.
// ponytail: 옛 ?v=날짜 는 게시일(posted_on)이었으나 공개 페이지는 시행일만 낸다. 시행일과 다른 날짜는 현재 판으로 간다
async function resolveVersion(itemUrl: string, v?: string) {
  if (!v) return undefined;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return v;
  try {
    const html = await (await fetch(itemUrl, { next: { revalidate: 300 } })).text();
    const want = `${m[1]}. ${+m[2]}. ${+m[3]}`;
    for (const a of html.matchAll(/<a[^>]*class="ed"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
      if (a[2].replace(/<[^>]+>/g, "").includes(want + " ")) return decodeURIComponent(a[1].split("/").pop()!);
    }
  } catch {}
  return undefined;
}

export default async function LegalPage({ doc, v, L = "ko" }: { doc: LegalDoc; v?: string; L?: Locale }) {
  const origin = termBaseUrl();
  const itemUrl = `${origin}/proofer/${QUIRY_LEGAL_ITEMS[doc]}`;
  const ver = await resolveVersion(itemUrl, v);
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
