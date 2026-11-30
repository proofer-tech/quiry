import { cookies, headers } from "next/headers";
import type { Metadata } from "next";
import { t, isLocale, type Locale } from "@/lib/i18n";
import { anonLocale } from "@/lib/locale";
import { DOCS, EDITION, PRIVACY_EDITIONS, LEGAL, docOn, effectiveOf, fmtLegalDate, type LegalDoc } from "@/lib/legal";
import { inline, parseMd, readLegalFile, type Block } from "@/lib/legal-md";
import { shareMeta } from "@/lib/seo";
import "./legal.css";

// 정책 페이지 공통 틀(시안 Legal). 본문은 한국어만 있고, 영어 화면에서는 그 사실을 한 줄로 알린다.
export async function legalLocale(): Promise<Locale> {
  const c = (await cookies()).get("q_locale")?.value;
  return isLocale(c) ? c : anonLocale((await headers()).get("accept-language"));
}

export async function legalMetadata(doc: LegalDoc): Promise<Metadata> {
  const L = await legalLocale();
  const d = DOCS.find((x) => x.key === doc)!;
  const title = t(L, "legal.meta.title", { doc: t(L, d.titleKey) }), description = t(L, d.descKey);
  const path = d.path;
  return { title, description, alternates: { canonical: "https://quiry.me" + path }, ...shareMeta(L, title, description, "https://quiry.me" + path), robots: !docOn(doc) ? { index: false, follow: false } : { index: true, follow: true } };
}

type Group = { head?: { text: string }; blocks: Block[] };
const PRIVACY_SUMMARY = ["collect", "why", "keep", "who", "abroad", "ask"];

export default async function LegalPage({ doc, v }: { doc: LegalDoc; v?: string }) {
  const L = await legalLocale();
  const ed = doc === "privacy" ? PRIVACY_EDITIONS.find((e) => e.date === v) ?? PRIVACY_EDITIONS[0] : null;
  const blocks = parseMd(readLegalFile(ed ? ed.file : `${doc}.ko.md`));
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
  const draft = !docOn(doc);
  const key = doc === "privacy" ? "privacyEffectiveDate" : "termsEffectiveDate";
  const date = fmtLegalDate(ed ? ed.date : EDITION[doc], L);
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
      <header className="top"><div className="wrap">
        <a href="/" aria-label={t(L, "landing.nav.home")}><img className="wm" src="/brand/quiry-wordmark.svg" alt="quiry" /></a>
        <a className="in" href="/login">{t(L, "legal.login")}</a>
      </div></header>
      <div className="wrap">
        <div className="hd">
          {draft && <p className="note draft" role="status">{t(L, "legal.draft")}</p>}
          {L === "en" && <p className="note draft">{t(L, "legal.koOnly")}</p>}
          <p className="eb">{t(L, "legal.eyebrow")}</p>
          <h1>{title}</h1>
          <div className="meta">
            <span>{t(L, "legal.edition", { date })}</span>
            <span>{t(L, "legal.effective")} {ed ? fmtLegalDate(ed.effective, L) : inline(effectiveOf(doc) ? "{{" + key + "}}" : "{{" + key + ":" + t(L, "legal.tbd") + "}}", L)}</span>
            {ed ? <span className="eds" aria-label={t(L, "legal.editionSelect")}>{PRIVACY_EDITIONS.map((e, i) => <a key={e.date} href={i ? `/privacy?v=${e.date}` : "/privacy"} aria-current={e === ed ? "true" : undefined}>{t(L, i ? "legal.edition" : "legal.editionCurrent", { date: fmtLegalDate(e.date, L) })}</a>)}</span> : <select aria-label={t(L, "legal.editionSelect")} defaultValue={EDITION[doc]}><option value={EDITION[doc]}>{t(L, "legal.editionCurrent", { date })}</option></select>}
          </div>
          <nav className="tabs" aria-label={t(L, "legal.tabs")}>
            {DOCS.map((d) => <a key={d.key} href={d.path} aria-current={d.key === doc ? "page" : undefined}>{t(L, d.titleKey)}</a>)}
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
      <footer className="ft"><div className="wrap">{t(L, "legal.footer")}</div></footer>
    </div>
  );
}
