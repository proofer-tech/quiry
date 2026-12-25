"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import SitePick from "@/components/console/SitePick";
import type { Locale } from "@/lib/i18n";
import { appFromUrl, compactSettingsTarget, siteScope, scopeHref, type SettingsApp } from "@/lib/settings-apps";

// url: 다른 호스트로 가는 항목(내 정보는 언제나 quiry.me). 현재 항목 판정은 href 로 한다
type Item = { href: string; label: string; icon?: ReactNode; url?: string };
type Group = { label: string | null; items: Item[]; acct?: boolean };
const COLOR: Record<SettingsApp, string> = { inquiry: "#344FE0", lead: "#6D28D9", form: "#0E7581", send: "#C2410C", link: "#0A7BC4", term: "#4D7C0F", family: "#344FE0" };

// 위쪽은 설정을 연 앱(주소의 app 쿼리 또는 /settings/app/<앱>)의 설정, 아래쪽 전체 설정과 내 계정은 앱과 상관없이 같다
export default function SettingsNav({ base, apps, sites, locale, groups, title, ariaLabel }: { base: string; apps: Record<SettingsApp, { title: string; items: Item[]; none: string }>; sites: { key: string; name: string; domain: string | null; icon: string | null }[]; locale: Locale; groups: Group[]; title: string; ariaLabel: string }) {
  const path = usePathname();
  const app = appFromUrl(path, useSearchParams().get("app"));
  const cur = apps[app];
  const q = app === "inquiry" ? "" : `?app=${app}`; // 전체 설정 링크는 연 앱을 기억한다
  // 문의 설정은 사이트 고르기로 모든 사이트 값과 사이트별 값을 오간다(/settings/s/<사이트>/...)
  const { key: siteKey, section } = siteScope(path);
  const scoped = app === "inquiry" && siteKey && sites.some((s) => s.key === siteKey) ? siteKey : null;
  const appBase = scoped ? `${base}/s/${encodeURIComponent(scoped)}` : base;
  const pick = sites.map((s) => ({ key: s.key, name: s.name, sub: s.domain, icon: s.icon, href: scopeHref(base, s.key, section) }));
  const router = useRouter();
  const nav = useRef<HTMLElement>(null);
  // 현재 항목이 메뉴 영역 밖이면 메뉴 컨테이너만 스크롤한다(scrollIntoView 는 페이지 본문까지 움직일 수 있다)
  useEffect(() => {
    const nv = nav.current, el = nv?.querySelector<HTMLElement>("[aria-current=page]");
    if (!nv || !el || nv.scrollHeight <= nv.clientHeight) return;
    const top = el.getBoundingClientRect().top - nv.getBoundingClientRect().top + nv.scrollTop;
    nv.scrollTop = top - (nv.clientHeight - el.offsetHeight) / 2;
  }, [path]);
  // 767 이하에서는 설정 화면을 쓰지 않는다: 내 정보와 내 알림 밖의 설정 주소는 내 정보로 보내고 컴퓨터에서 열라는 안내를 띄운다
  useEffect(() => {
    const to = matchMedia("(max-width: 767px)").matches ? compactSettingsTarget(path, base) : null;
    if (to) router.replace(to);
  }, [path, base, router]);
  return (
    <nav ref={nav} className="q-side" aria-label={ariaLabel}>
      <h2>{title}</h2>
      {app !== "family" && <div>
        <div className="q-side-label" style={{ paddingTop: 4, display: "flex", alignItems: "center", gap: 6 }}><span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: "50%", background: COLOR[app] }} />{cur.title}</div>
        {app === "inquiry" && sites.length > 0 && (
          <div style={{ margin: "4px 0 8px" }}>
            <SitePick locale={locale} variant="field" all={{ href: scopeHref(base, null, section) }} footHref={`${base}/sites/new`}
              current={pick.find((s) => s.key === scoped) ?? "all"} items={pick} />
          </div>
        )}
        {cur.items.length ? <div className="q-side-group">{cur.items.map((i) => <Row key={i.href} i={i} base={appBase} path={path} q="" />)}</div> : <p style={{ margin: "4px 12px", color: "var(--q-ink-sub)", fontSize: 13 }}>{cur.none}</p>}
      </div>}
      {groups.map((g, n) => (
        <div key={n} className={g.acct ? "q-nav-acct" : undefined}>
          {g.label && <div className="q-side-label">{g.label}</div>}
          <div className="q-side-group">{g.items.map((i) => <Row key={i.href} i={i} base={base} path={path} q={q} />)}</div>
        </div>
      ))}
    </nav>
  );
}

function Row({ i, base, path, q }: { i: Item; base: string; path: string; q: string }) {
  const href = base + i.href;
  const on = i.href === "" ? path === base : path === href || path.startsWith(href + "/");
  return <Link href={i.url ?? href + q} className="q-nav-item" aria-current={on ? "page" : undefined}>{i.icon}<span>{i.label}</span></Link>;
}
