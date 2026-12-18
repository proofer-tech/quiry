import DocsHeader from "@/components/DocsHeader";
import SiteFooter from "@/components/SiteFooter";
import type { Metadata } from "next";
import { t, type Locale } from "@/lib/i18n";
import { DOCS, QUIRY_LEGAL_ITEMS, fmtLegalDate, type LegalDoc } from "@/lib/legal";
import { inline, parseMd, type Block } from "@/lib/legal-md";
import { pickEdition } from "@/lib/legal-edition";
import { loadLegalTexts } from "@/lib/legal-data-public";
import { kstToday } from "@/lib/term-public";
import { notFound } from "next/navigation";
import { shareMeta } from "@/lib/seo";
import "./legal.css";

// 정책 페이지 공통 틀(시안 Legal). 본문은 한국어만 있고, 영어 화면에서는 그 사실을 한 줄로 알린다.
// 한 주소는 한 언어만 낸다: /privacy 는 ko, /en/privacy 는 en (쿠키와 Accept-Language 는 보지 않는다)
const ORIGIN = "https://quiry.me";
const lp = (path: string, L: Locale) => (L === "en" ? "/en" + path : path);

export async function legalMetadata(doc: LegalDoc, L: Locale): Promise<Metadata> {
  const docOn = (await loadLegalTexts(QUIRY_LEGAL_ITEMS[doc])).some((x) => x.effective_on <= kstToday(new Date()));
  const d = DOCS.find((x) => x.key === doc)!;
  const title = t(L, "legal.meta.title", { doc: t(L, d.titleKey) }), description = t(L, d.descKey);
  const url = ORIGIN + lp(d.path, L);
  return {
    title: { absolute: title }, description,
    alternates: { canonical: url, languages: { ko: ORIGIN + d.path, en: ORIGIN + lp(d.path, "en"), "x-default": ORIGIN + d.path } },
    ...shareMeta(L, title, description, url), robots: !docOn ? { index: false, follow: false } : { index: true, follow: true },
  };
}

type Group = { head?: { text: string }; blocks: Block[] };
const PRIVACY_SUMMARY = ["collect", "why", "keep", "who", "abroad", "ask"];

export default async function LegalPage({ doc, v, L = "ko" }: { doc: LegalDoc; v?: string; L?: Locale }) {
  const { list: eds, shown: ed, inForce } = pickEdition(await loadLegalTexts(QUIRY_LEGAL_ITEMS[doc]), kstToday(new Date()), v);
  if (!ed) notFound();
  const blocks = parseMd(ed.text.body);
  const groups: Group[] = [{ blocks: [] }];
  for (const b of blocks) {
    if (b.t === "h2") groups.push({ head: { text: b.text }, blocks: [] });
    else groups[groups.length - 1].blocks.push(b);
  }
  // 처리방침 제목은 "N. 제목"이라 번호를 떼어 따로 그린다. 12번은 고객사 안내 주소(#customer)다
  const idOf = (text: string, i: number) => {
    const n = /^(\d+)\. /.exec(text)?.[1];
    return n === "12" && doc === "privacy" ? "customer" : n ? `s${n}` : `h${i}`;
  };
  const h2s = groups.filter((g) => g.head);
  // 조항(제N조)이 제목인 문서(처리위탁 약관)는 조항을 목차에 올린다
  const toc: { id: string; text: string }[] = [];
  let idx = 0;
  const arts = new Map<Block, string>();
  const gid = new Map<Group, string>();
  groups.forEach((g) => {
    if (g.head) { const id = idOf(g.head.text, idx++); gid.set(g, id); toc.push({ id, text: g.head.text }); }
    if (h2s.length < 3) g.blocks.forEach((b) => { if (b.t === "h3" && b.text.startsWith("\uc81c")) { const id = `a${idx++}`; arts.set(b, id); toc.push({ id, text: b.text }); } });
  });
  const draft = !inForce;
  const date = fmtLegalDate(ed.date, L);
  const title = t(L, DOCS.find((d) => d.key === doc)!.titleKey);
  const render = (b: Block, k: number) => {
    if (b.t === "h3") return <h3 key={k} id={arts.get(b)}>{inline(b.text, L)}</h3>;
    if (b.t === "p") return <p key={k} className={k === 0 && !groups[0].head && doc === "privacy" ? "lead" : undefined}>{inline(b.text, L)}</p>;
    if (b.t === "ul" || b.t === "ol") {
      const Tag = b.t;
      return <Tag key={k}>{b.items.map((it, i) => <li key={i}>{inline(it.text, L)}{it.sub.length > 0 && <ul>{it.sub.map((s, j) => <li key={j}>{inline(s, L)}</li>)}</ul>}</li>)}</Tag>;
    }
    if (b.t === "table") return <div key={k} className="tb"><table><thead><tr>{b.head.map((h, i) => <th key={i}>{inline(h, L)}</th>)}</tr></thead><tbody>{b.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{inline(c, L)}</td>)}</tr>)}</tbody></table></div>;
    return null;
  };
  return (
    <div className="lg">
      <DocsHeader L={L} />
      <div className="wrap">
        <div className="hd">
          {draft && <p className="note draft" role="status">{t(L, "legal.draft")}</p>}
          {L === "en" && <p className="note draft">{t(L, "legal.koOnly")}</p>}
          <p className="eb">{t(L, "legal.eyebrow")}</p>
          <h1>{title}</h1>
          <div className="meta">
            <span>{t(L, "legal.edition", { date })}</span>
            <span>{t(L, "legal.effective")} {fmtLegalDate(ed.effective, L)}</span>
            {eds.length > 1 ? <span className="eds" aria-label={t(L, "legal.editionSelect")}>{eds.map((e) => <a key={e.text.id} href={lp(e.state === "current" ? `/${doc}` : `/${doc}?v=${eds.filter((x) => x.date === e.date).length > 1 ? e.text.version : e.date}`, L)} aria-current={e === ed ? "true" : undefined}>{t(L, e.state === "current" ? "legal.editionCurrent" : "legal.edition", { date: fmtLegalDate(e.date, L) })}{e.state === "upcoming" ? ` (${t(L, "legal.upcoming")})` : ""}</a>)}</span> : <select aria-label={t(L, "legal.editionSelect")} defaultValue={ed.date}><option value={ed.date}>{t(L, "legal.editionCurrent", { date })}</option></select>}
          </div>
          <nav className="tabs" aria-label={t(L, "legal.tabs")}>
            {DOCS.map((d) => <a key={d.key} href={lp(d.path, L)} aria-current={d.key === doc ? "page" : undefined}>{t(L, d.titleKey)}</a>)}
          </nav>
        </div>
        {doc === "privacy" && (
          <dl className="sum" aria-label={t(L, "legal.sum.aria")}>
            {PRIVACY_SUMMARY.map((k) => <div key={k}><dt>{t(L, `legal.sum.${k}.q`)}</dt><dd>{inline(t(L, `legal.sum.${k}.a`), L)}</dd></div>)}
          </dl>
        )}
        <div className="body">
          <nav className="toc" aria-label={t(L, "legal.toc")}>
            <p>{t(L, "legal.toc")}</p>
            <ol>{toc.map((x) => <li key={x.id}><a href={`#${x.id}`}>{x.text}</a></li>)}</ol>
          </nav>
          <article lang="ko">
            {groups.map((g, gi) => {
              const m = g.head ? /^(\d+)\. (.*)$/.exec(g.head.text) : null;
              const id = gid.get(g);
              if (!g.head && !g.blocks.length) return null;
              return (
                <section key={gi}>
                  {g.head && <h2 id={id}>{m ? <><span className="n">{m[1]}</span>{m[2]}</> : g.head.text}</h2>}
                  {g.blocks.map((b, k) => render(b, k))}
                </section>
              );
            })}
          </article>
        </div>
      </div>
      <SiteFooter L={L} maxw={1120} pad={40} />
    </div>
  );
}
