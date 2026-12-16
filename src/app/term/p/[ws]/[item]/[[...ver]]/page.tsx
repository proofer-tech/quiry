import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { t, pickLocale } from "@/lib/i18n";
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
const day = (d: string) => { const [y, m, dd] = d.split("-"); return `${y}년 ${+m}월 ${+dd}일`; };
const pubShort = (iso: string) => { const d = new Date(Date.parse(iso) + 9 * 3600_000); return `${d.getUTCMonth() + 1}. ${d.getUTCDate()}`; };
const short = (d: string) => { const [y, m, dd] = d.split("-"); return `${y}. ${+m}. ${+dd}`; };

export async function generateMetadata({ params }: { params: Promise<P> }): Promise<Metadata> {
  const { ws, item } = await params;
  const d = await loadPubTerm(decodeURIComponent(ws), item);
  return { title: d ? `${d.item.name} | ${d.ws.name}` : "약관", robots: { index: !!d, follow: !!d } };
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
  const L = pickLocale((await headers()).get("accept-language"));
  const brand = termShowsBrand(d.ws.settings, d.ws.plan);
  const logo = ((d.ws.settings as { theme?: { logo?: { light?: unknown } } } | null)?.theme?.logo?.light);
  const logoUrl = typeof logo === "string" && logo ? logo : null;
  const secs = bl.reduce<{ h?: (typeof bl)[number]; ps: (typeof bl)[number][] }[]>((a, b) => { if (b.kind === "h" || !a.length) a.push(b.kind === "h" ? { h: b, ps: [] } : { ps: [b] }); else a[a.length - 1].ps.push(b); return a; }, []);
  const sections = secs.map((c, i) => <section key={i} id={c.h && c.h.kind === "h" ? c.h.id : undefined}>{c.h && <h2>{c.h.text}</h2>}{c.ps.map((p, j) => <MdBlock key={j} text={p.text} />)}</section>);
  const nextUp = kind(cur) !== "up" ? v.upcoming[0] : null;
  const brandEl = brand && <a className="brand" href={termBaseUrl() + "/?utm_source=term&utm_medium=badge"} target="_blank" rel="noopener" aria-label={t(L, "term.pub.brandAria")}><img src="/brand/quiry-favicon.svg" alt="" width={16} height={16} />{t(L, "term.pub.brand")}</a>;
  if (em) {
    const ver = `${cur.version} · ${short(cur.effective_on)} 시행`;
    const body = sections;
    if (em === "inline") return (
      <div className="tp emb inline"><style>{"html,html body{background:transparent!important;color-scheme:light}"}</style><HeightBridge /><span className="ver">{ver}</span><div className="doc">{body}</div>{brandEl && <div className="by">{brandEl}</div>}</div>
    );
    return (
      <div className={`tp emb ${em}`} role="dialog" aria-label={d.item.name}>
        <div className="mh"><b>{d.item.name}</b><span className="ver">{ver}</span><CloseButton /></div>
        <div className="scroll"><div className={em === "layer" ? "wrap" : "pad"}><div className="doc">{body}</div></div></div>
        <div className="by"><a href={url(cur)} target="_blank" rel="noopener">이전 버전 보기 · 공개 주소에서 열기</a>{brandEl}</div>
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
            <span className={`chip${kind(cur) === "old" ? " g" : ""}`}>{kind(cur) === "up" ? "시행 예정" : kind(cur) === "cur" ? "현재 버전" : "이전 버전"}</span>
            <span>{day(cur.effective_on)} 시행 · {cur.version}</span>
            {older && !prev && <a href={`${url(cur)}?vs=${older.version}`}>{older.version} 과 비교</a>}
            {prev && <a href={url(cur)}>비교 닫기</a>}
          </div></div>
          {kind(cur) === "old" && v.current && <p className="note">이 버전은 {cur.until ? `${day(cur.until)}까지` : ""} 시행했어요. <a href={url(v.current)}>현재 버전 보기</a></p>}
          {nextUp && <p className="note">{day(nextUp.effective_on)}부터 새 버전({nextUp.version})이 시행됩니다. <a href={url(nextUp)}>새 버전 미리 보기</a></p>}
          {prev && <p className="note">{prev.version} 과 비교한 결과입니다. 초록은 새로 생긴 내용, 빨강은 사라진 내용입니다.</p>}
          {rows
            ? rows.map((r, i) => <div key={i} className={r.op === "same" ? undefined : r.op}><MdBlock text={r.text} /></div>)
            : sections}
        </main>
        <aside>
          {!rows && toc(bl).length > 0 && <nav aria-label="목차"><h2>목차</h2>{toc(bl).map((h) => <a key={h.id} className="toc" href={`#${h.id}`}>{h.text}</a>)}</nav>}
          <h2>버전</h2>
          {all.map((t) => (
            <a key={t.id} className="ed" href={url(t)} aria-current={t.id === cur.id ? "page" : undefined}>
              <b>{t.version}{kind(t) === "up" ? <> <span className="chip g">시행 예정</span></> : kind(t) === "cur" ? <> <span className="chip">현재 버전</span></> : null}</b>
              <small>{kind(t) === "old" ? `${short(t.effective_on)} ~ ${t.until ? short(t.until) : ""}` : `${short(t.effective_on)} 시행${kind(t) === "up" ? ` · ${pubShort(t.published_at)} 게시` : ""}`}</small>
            </a>
          ))}
          <small>이전 버전도 삭제하지 않고 이 주소에서 볼 수 있습니다.</small>
        </aside>
      </div>
      <footer className="foot"><span>{d.ws.name} · {termBaseUrl().replace(/^https?:\/\//, "")}{url(cur)}</span>{brandEl}</footer>
    </div>
  );
}
