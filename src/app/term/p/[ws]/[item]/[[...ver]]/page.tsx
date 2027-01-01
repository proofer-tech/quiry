import type { Metadata } from "next";
import { brandedMeta } from "@/lib/host-brand";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { t, pickLocale, INTL_LOCALE, type Locale } from "@/lib/i18n";
import { loadPubTerm } from "@/lib/term-data";
import { classify, blocks, toc, diffBlocks, kstToday, type Listed } from "@/lib/term-public";
import { MdBlock } from "@/lib/term-md";
import { termShowsBrand } from "@/lib/term-settings";
import { termBaseUrl } from "@/lib/base-url";
import "../../../../pub.css";
import { HeightBridge, CloseButton } from "./Bridge";

export const dynamic = "force-dynamic";
type P = { ws: string; item: string; ver?: string[] };

// 공개 약관(시안 TermPublic): 로그인 없이 연다. 현재 버전과 시행 예정 버전, 버전 고정 주소(/<ws>/<항목>/<버전>), 이전 버전과 비교(?vs=<버전>).
// 배포 메모는 읽지도 싣지도 않는다(D25). 본문은 src/lib/term-md.tsx 로 마크다운(표, 목록, 굵게, 링크)을 그린다
// 날짜: ko 는 "2026년 3월 1일"(긴 꼴), "2026. 3. 1"(짧은 꼴), en 은 "March 1, 2026", "Mar 1, 2026"
const fmt = (L: Locale, d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(INTL_LOCALE[L], { timeZone: "UTC", ...o }).format(new Date(`${d}T00:00:00Z`));
const day = (L: Locale, d: string) => fmt(L, d, { year: "numeric", month: "long", day: "numeric" });
const short = (L: Locale, d: string) => L === "ko" ? fmt(L, d, { year: "numeric", month: "numeric", day: "numeric" }).replace(/\.$/, "") : fmt(L, d, { year: "numeric", month: "short", day: "numeric" });
// 게시 시각(timestamptz)은 한국 날짜의 월과 일만 보인다
const pubShort = (L: Locale, iso: string) => { const d = new Date(Date.parse(iso) + 9 * 3600_000).toISOString().slice(0, 10); return L === "ko" ? fmt(L, d, { month: "numeric", day: "numeric" }).replace(/\.$/, "") : fmt(L, d, { month: "short", day: "numeric" }); };
const locale = async () => pickLocale((await headers()).get("accept-language"));

export async function generateMetadata({ params }: { params: Promise<P> }): Promise<Metadata> {
  const { ws, item } = await params;
  const d = await loadPubTerm(decodeURIComponent(ws), item);
  const L = await locale();
  return { ...brandedMeta(d ? `${d.item.name} | ${d.ws.name}` : t(L, "term.page.title"), (await headers()).get("host"), L), ...(d?.ws.logoUrl && { icons: { icon: d.ws.logoUrl } }), robots: { index: !!d, follow: !!d } };
}

export default async function Page({ params, searchParams }: { params: Promise<P>; searchParams: Promise<{ vs?: string; embed?: string }> }) {
  const p = await params;
  const slug = decodeURIComponent(p.ws);
  const ver = p.ver?.length ? decodeURIComponent(p.ver[0]) : null;
  if (p.ver && p.ver.length > 1) notFound();
  const d = await loadPubTerm(slug, p.item);
  if (!d) notFound();
  const today = kstToday(new Date());
  const v = classify(d.texts, today, ver);
  const cur = v.shown;
  if (!cur) notFound();
  const base = `/${p.ws}/${p.item}`;
  const url = (t: Listed) => `${base}/${t.version}`;
  const all = [...v.upcoming.slice().reverse(), ...(v.current ? [v.current] : []), ...v.past];
  const sp = await searchParams;
  const vs = sp.vs;
  const em = sp.embed === "inline" || sp.embed === "layer" ? sp.embed : sp.embed === "1" ? "modal" : null; // 임베드: inline 본문만, modal 과 layer 는 머리말에 닫기
  const prev = vs ? all.find((t) => t.version === vs && t.id !== cur.id) ?? null : null;
  const kind = (t: Listed) => (t.effective_on > today ? "up" : t.id === v.current?.id ? "cur" : "old");
  const bl = blocks(cur.body);
  const rows = prev ? diffBlocks(blocks(prev.body), bl) : null;
  const older = all.filter((t) => t.effective_on < cur.effective_on)[0]; // 보는 버전의 바로 이전
  const L = await locale();
  const brand = termShowsBrand(d.ws.settings, d.ws);
  const logoUrl = d.ws.logoUrl;
  const secs = bl.reduce<{ h?: (typeof bl)[number]; ps: (typeof bl)[number][] }[]>((a, b) => { if (b.kind === "h" || !a.length) a.push(b.kind === "h" ? { h: b, ps: [] } : { ps: [b] }); else a[a.length - 1].ps.push(b); return a; }, []);
  const sections = secs.map((c, i) => <section key={i} id={c.h && c.h.kind === "h" ? c.h.id : undefined}>{c.h && <h2>{c.h.text}</h2>}{c.ps.map((p, j) => <MdBlock key={j} text={p.text} />)}</section>);
  const nextUp = kind(cur) !== "up" ? v.upcoming[0] : null;
  const brandEl = brand && <a className="brand" href={termBaseUrl() + "/?utm_source=term&utm_medium=badge"} target="_blank" rel="noopener" aria-label={t(L, "term.pub.brandAria")}><img src="/brand/quiry-favicon.svg" alt="" width={16} height={16} />{t(L, "term.pub.brand")}</a>;
  if (em) {
    const ver = `${cur.version} · ${t(L, "term.page.eff", { date: short(L, cur.effective_on) })}`;
    const body = sections;
    if (em === "inline") return (
      <div className="tp emb inline"><style>{"html,html body{background:transparent!important;color-scheme:light}"}</style><HeightBridge /><span className="ver">{ver}</span><div className="doc">{body}</div>{brandEl && <div className="by">{brandEl}</div>}</div>
    );
    return (
      <div className={`tp emb ${em}`} role="dialog" aria-label={d.item.name}>
        <div className="mh"><b>{d.item.name}</b><span className="ver">{ver}</span><CloseButton label={t(L, "term.page.closeAria")} /></div>
        <div className="scroll"><div className={em === "layer" ? "wrap" : "pad"}><div className="doc">{body}</div></div></div>
        <div className="by"><a href={url(cur)} target="_blank" rel="noopener">{t(L, "term.page.openPublic")}</a>{brandEl}</div>
      </div>
    );
  }
  return (
    <div className="tp">
      <header className="bar"><span className={`fav${logoUrl ? " logo" : ""}`} aria-hidden="true">{logoUrl ? <img src={logoUrl} alt="" width={20} height={20} /> : d.ws.name.slice(0, 1)}</span><b>{d.ws.name}</b><span style={{ flex: 1 }}></span><a href={`/${p.ws}/terms`}>{t(L, "term.pub.all", { name: d.ws.name })}</a></header>
      <div className="grid">
        <main className="doc">
          <div className="hd"><h1>{d.item.name}</h1>
          <div className="meta">
            <span className={`chip${kind(cur) === "old" ? " g" : ""}`}>{t(L, `term.page.${kind(cur)}`)}</span>
            <span>{t(L, "term.page.eff", { date: day(L, cur.effective_on) })} · {cur.version}</span>
            {older && !prev && <a href={`${url(cur)}?vs=${older.version}`}>{t(L, "term.page.compare", { ver: older.version })}</a>}
            {prev && <a href={url(cur)}>{t(L, "term.page.compareClose")}</a>}
          </div></div>
          {kind(cur) === "old" && v.current && <p className="note">{cur.until ? t(L, "term.page.pastUntil", { date: day(L, cur.until) }) : t(L, "term.page.past")} <a href={url(v.current)}>{t(L, "term.page.viewCur")}</a></p>}
          {nextUp && <p className="note">{t(L, "term.page.nextUp", { date: day(L, nextUp.effective_on), ver: nextUp.version })} <a href={url(nextUp)}>{t(L, "term.page.previewNew")}</a></p>}
          {prev && <p className="note">{t(L, "term.page.diffNote", { ver: prev.version })}</p>}
          {rows
            ? rows.map((r, i) => <div key={i} className={r.op === "same" ? undefined : r.op}><MdBlock text={r.text} /></div>)
            : sections}
        </main>
        <aside>
          {!rows && toc(bl).length > 0 && <nav aria-label={t(L, "term.page.toc")}><h2>{t(L, "term.page.toc")}</h2>{toc(bl).map((h) => <a key={h.id} className="toc" href={`#${h.id}`}>{h.text}</a>)}</nav>}
          <h2>{t(L, "term.page.versions")}</h2>
          {all.map((x) => (
            <a key={x.id} className="ed" href={url(x)} aria-current={x.id === cur.id ? "page" : undefined}>
              <b>{x.version}{kind(x) === "up" ? <> <span className="chip g">{t(L, "term.page.up")}</span></> : kind(x) === "cur" ? <> <span className="chip">{t(L, "term.page.cur")}</span></> : null}</b>
              <small>{kind(x) === "old" ? `${short(L, x.effective_on)} ~ ${x.until ? short(L, x.until) : ""}` : `${t(L, "term.page.eff", { date: short(L, x.effective_on) })}${kind(x) === "up" ? ` · ${t(L, "term.page.posted", { date: pubShort(L, x.published_at) })}` : ""}`}</small>
            </a>
          ))}
          <small>{t(L, "term.page.kept")}</small>
        </aside>
      </div>
      <footer className="foot"><span>{d.ws.name} · {termBaseUrl().replace(/^https?:\/\//, "")}{url(cur)}</span>{brandEl}</footer>
    </div>
  );
}
