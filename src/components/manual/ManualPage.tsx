import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { t, type Locale } from "@/lib/i18n";
import { MANUAL_GROUPS, MANUAL_INDEX, MANUAL_SLUGS, manualPath, manualTitle, readManual } from "@/lib/manual";
import { inlineManual, parseManual, plain, type MBlock } from "@/lib/manual-md";
import { shareMeta } from "@/lib/seo";
import { JsonLd } from "@/components/JsonLd";
import "./manual.css";

// 매뉴얼 한 장. /docs/[[...slug]] 는 한국어, /en/docs/[[...slug]] 는 영어로 이 컴포넌트를 부른다(주소가 언어를 정한다).
const BASE = "https://quiry.me";
export const manualSlug = (slug: string[] | undefined) => (!slug?.length ? MANUAL_INDEX : slug.length === 1 && slug[0] !== MANUAL_INDEX && MANUAL_SLUGS.includes(slug[0]) ? slug[0] : null);

export function manualMetadata(locale: Locale, slug: string | null): Metadata {
  if (!slug) return {};
  const title = manualTitle(slug, locale);
  const first = parseManual(readManual(slug, locale)).find((b) => b.t === "p");
  const mt = slug === MANUAL_INDEX ? t(locale, "manual.meta.home") : t(locale, "manual.meta.title", { title });
  const md = first && first.t === "p" ? plain(first.text) : t(locale, "manual.meta.desc");
  return {
    title: mt,
    description: md,
    ...shareMeta(locale, mt, md, BASE + manualPath(locale, slug)),
    alternates: { canonical: BASE + manualPath(locale, slug), languages: { ko: BASE + manualPath("ko", slug), en: BASE + manualPath("en", slug) }, types: slug === MANUAL_INDEX ? undefined : { "text/markdown": BASE + manualPath(locale, slug) + ".md" } },
    robots: { index: true, follow: true },
  };
}

export default function ManualPage({ locale: L, slug }: { locale: Locale; slug: string | null }) {
  if (!slug) notFound();
  const blocks = parseManual(readManual(slug, L));
  const title = manualTitle(slug, L);
  const first = blocks.find((b) => b.t === "p");
  const lead = first && first.t === "p" ? plain(first.text) : undefined;
  const href = (url: string) => (url.startsWith("/docs") ? (L === "en" ? "/en" : "") + url : url);
  const il = (s: string) => inlineManual(s, href);
  const other: Locale = L === "ko" ? "en" : "ko";
  const order = MANUAL_SLUGS;
  const at = order.indexOf(slug);
  const prev = at > 0 ? order[at - 1] : null, next = at < order.length - 1 ? order[at + 1] : null;
  let h = 0;
  const render = (b: MBlock, k: number) => {
    if (b.t === "h2") return <h2 key={k} id={`s${++h}`}>{il(b.text)}</h2>;
    if (b.t === "h3") return <h3 key={k}>{il(b.text)}</h3>;
    if (b.t === "p") return <p key={k} className={k === 0 ? "lead" : undefined}>{il(b.text)}</p>;
    if (b.t === "note") return <p key={k} className="note">{il(b.text)}</p>;
    if (b.t === "code") return <pre key={k}><code>{b.text}</code></pre>;
    if (b.t === "ul" || b.t === "ol") {
      const Tag = b.t;
      return <Tag key={k}>{b.items.map((it, i) => <li key={i}>{il(it.text)}{it.sub.length > 0 && <ul>{it.sub.map((s, j) => <li key={j}>{il(s)}</li>)}</ul>}</li>)}</Tag>;
    }
    if (b.t !== "table") return null;
    return <div key={k} className="tb"><table><thead><tr>{b.head.map((c, i) => <th key={i}>{il(c)}</th>)}</tr></thead><tbody>{b.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{il(c)}</td>)}</tr>)}</tbody></table></div>;
  };
  const nav = (
    <>
      <a className="ni" href={manualPath(L, MANUAL_INDEX)} aria-current={slug === MANUAL_INDEX ? "page" : undefined}>{manualTitle(MANUAL_INDEX, L)}</a>
      {MANUAL_GROUPS.map((g) => (
        <div key={g.key} className="grp">
          <p>{t(L, `manual.group.${g.key}`)}</p>
          {g.slugs.map((s) => <a key={s} className="ni" href={manualPath(L, s)} aria-current={s === slug ? "page" : undefined}>{manualTitle(s, L)}</a>)}
        </div>
      ))}
    </>
  );
  return (
    <div className="mn" lang={L}>
      <JsonLd data={{ "@context": "https://schema.org", "@graph": [
        { "@type": "TechArticle", headline: title, description: lead, mainEntityOfPage: BASE + manualPath(L, slug), url: BASE + manualPath(L, slug), inLanguage: L, publisher: { "@type": "Organization", name: "quiry", url: BASE } },
        { "@type": "BreadcrumbList", itemListElement: [
          { "@type": "ListItem", position: 1, name: t(L, "manual.title"), item: BASE + manualPath(L, MANUAL_INDEX) },
          ...(slug === MANUAL_INDEX ? [] : [{ "@type": "ListItem", position: 2, name: title, item: BASE + manualPath(L, slug) }]),
        ] },
      ] }} />
      <header className="top"><div className="wrap">
        <span className="brand">
          <a href="/" aria-label={t(L, "landing.nav.home")}><img className="wm" src="/brand/quiry-wordmark.svg" alt="quiry" /></a>
          <a className="lbl" href={manualPath(L, MANUAL_INDEX)}>{t(L, "manual.title")}</a>
        </span>
        <span className="acts">
          <a className="in" href={manualPath(other, slug)} lang={other} hrefLang={other}>{t(other, `settings.language.${other}`)}</a>
          <a className="in" href="/login">{t(L, "legal.login")}</a>
        </span>
      </div></header>
      <div className="wrap body">
        <nav className="side" aria-label={t(L, "manual.nav")}>
          <details className="menu"><summary>{t(L, "manual.menu")}</summary>{nav}</details>
          <div className="full">{nav}</div>
        </nav>
        <main>
          <article>
            <h1>{title}</h1>
            {blocks.map(render)}
          </article>
          <nav className="pager" aria-label={t(L, "manual.pager")}>
            {prev ? <a href={manualPath(L, prev)}><span>{t(L, "manual.prev")}</span>{manualTitle(prev, L)}</a> : <span />}
            {next ? <a className="nx" href={manualPath(L, next)}><span>{t(L, "manual.next")}</span>{manualTitle(next, L)}</a> : <span />}
          </nav>
        </main>
      </div>
      <footer className="ft"><div className="wrap">{t(L, "legal.footer")}</div></footer>
    </div>
  );
}
