import type { Metadata } from "next";
import { brandedMeta } from "@/lib/host-brand";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { t, pickLocale, INTL_LOCALE } from "@/lib/i18n";
import { loadPubList } from "@/lib/term-data";
import { classify, kstToday } from "@/lib/term-public";
import "../../../pub.css";

export const dynamic = "force-dynamic";

// 공개 약관 목록: 배포한 버전이 있는 항목만 이름순으로. 항목 페이지와 같은 머리줄과 토큰을 쓴다.
export async function generateMetadata({ params }: { params: Promise<{ ws: string }> }): Promise<Metadata> {
  const d = await loadPubList(decodeURIComponent((await params).ws));
  const h = await headers();
  const L = pickLocale(h.get("accept-language"));
  return { ...brandedMeta(d ? t(L, "term.pub.list.title", { name: d.ws.name }) : t(L, "term.page.title"), h.get("host"), L), ...(d?.ws.logoUrl && { icons: { icon: d.ws.logoUrl } }), robots: { index: !!d, follow: !!d } };
}

export default async function Page({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const d = await loadPubList(decodeURIComponent(ws));
  if (!d) notFound();
  const L = pickLocale((await headers()).get("accept-language"));
  const today = kstToday(new Date());
  const logoUrl = d.ws.logoUrl;
  return (
    <div className="tp">
      <header className="bar"><span className={`fav${logoUrl ? " logo" : ""}`} aria-hidden="true">{logoUrl ? <img src={logoUrl} alt="" width={20} height={20} /> : d.ws.name.slice(0, 1)}</span><b>{d.ws.name}</b></header>
      <div className="grid" style={{ gridTemplateColumns: "minmax(0,1fr)" }}>
        <main className="doc">
          <div className="hd"><h1>{t(L, "term.pub.list.title", { name: d.ws.name })}</h1></div>
          {d.items.length === 0 && <p>{t(L, "term.pub.list.empty")}</p>}
          {d.items.map((i) => {
            const v = classify(i.texts, today);
            const cur = v.shown;
            if (!cur) return null;
            const up = !v.current;
            return (
              <a key={i.key} className="ed" href={`/${ws}/${i.key}`}>
                <b>{i.name}</b>
                <small>{cur.version} · {up ? t(L, "term.pub.list.upcoming") + " · " : ""}{t(L, "term.pub.list.eff", { date: L === "ko" ? cur.effective_on : new Intl.DateTimeFormat(INTL_LOCALE[L], { timeZone: "UTC", year: "numeric", month: "short", day: "numeric" }).format(new Date(`${cur.effective_on}T00:00:00Z`)) })}</small>
              </a>
            );
          })}
        </main>
      </div>
    </div>
  );
}
