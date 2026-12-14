"use client";

import { useState } from "react";
import Link from "next/link";
import { Popover } from "./Popover";

// 한 사이트를 고르는 곳(시안 CmpSitePick): 파비콘, 이름, 도메인. 파비콘이 없거나 깨지면 이름 첫 글자.
// all 이면 메뉴 맨 위에 "모든 사이트". 항목은 주소(href)로 이동한다. 공통 컴포넌트 68a13050 이 들어오면 그 파일이 이 파일을 대신한다.
export type PickSite = { key: string; name: string; domain: string | null; icon: string | null };

export function Fav({ src, name, size = 20 }: { src: string | null; name: string; size?: number }) {
  const [bad, setBad] = useState(false);
  return (
    <span className="qsp-fav" aria-hidden="true" style={{ width: size, height: size }}>
      {src && !bad ? <img src={src} alt="" width={16} height={16} decoding="async" onError={() => setBad(true)} /> : (name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}

export default function SitePick({ sites, current, all, href, L }: {
  sites: PickSite[]; current: string | null; all?: boolean; href: (key: string | null) => string;
  L: { label: string; all: string; allSub: string; title: string };
}) {
  const cur = sites.find((s) => s.key === current) ?? null;
  return (
    <Popover className="qsp" summary={
      <summary className="qsp-btn" aria-label={`${L.label}: ${cur?.name ?? L.all}`}>
        {cur ? <Fav src={cur.icon} name={cur.name} /> : <span className="qsp-fav" aria-hidden="true">▦</span>}
        <span className="qsp-name">{cur?.name ?? L.all}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </summary>
    }>
      <div className="qsp-menu" role="menu">
        <b className="qsp-title">{L.title}</b>
        {all && <>
          <Link role="menuitem" className="qsp-it" href={href(null)} aria-current={!cur ? "true" : undefined}><span className="qsp-fav" aria-hidden="true">▦</span><span className="qsp-t"><b>{L.all}</b><small>{L.allSub}</small></span></Link>
          <hr className="qsp-sep" />
        </>}
        {sites.map((s) => (
          <Link key={s.key} role="menuitem" className="qsp-it" href={href(s.key)} aria-current={cur?.key === s.key ? "true" : undefined}><Fav src={s.icon} name={s.name} /><span className="qsp-t"><b>{s.name}</b>{s.domain && <small>{s.domain}</small>}</span></Link>
        ))}
      </div>
    </Popover>
  );
}
