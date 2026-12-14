"use client";

import { useState } from "react";
import Link from "next/link";
import { Popover } from "./Popover";
import Icon from "./Icon";
import { t, type Locale } from "@/lib/i18n";
import "./site-pick.css";

// 한 사이트(또는 보내는 사람)를 고르는 공통 메뉴. 시안 CmpSitePick. 이름 첫 글자 대체는 사진이 없거나 불러오기에 실패했을 때다.
export type SitePickItem = { key: string; name: string; sub: string | null; icon: string | null; href: string };
type Props = {
  locale: Locale; kind?: "site" | "sender"; variant?: "ghost" | "field";
  current: SitePickItem | "all"; items: SitePickItem[];
  all?: { href: string; onPick?: () => void }; // 있으면 메뉴 맨 위에 "모든 사이트"
  footHref: string; open?: boolean; onPick?: (key: string) => void; // onPick 이 있으면 항목은 이동하지 않고 고르기만 한다
  // open 은 시안 비교용 초기 열림
};

export function Fav({ src, name, size }: { src: string | null; name: string; size?: number }) {
  const [bad, setBad] = useState<string | null>(null);
  return (
    <span className="qsp-fav" aria-hidden="true" style={size ? { width: size, height: size } : undefined}>
      {src && bad !== src ? <img src={src} alt="" width={16} height={16} decoding="async" onError={() => setBad(src)} /> : (name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}
const AllFav = () => <span className="qsp-fav qsp-all" aria-hidden="true"><Icon name="grid" /></span>;

export default function SitePick({ locale: L, kind = "site", variant = "ghost", current, items, all, footHref, open, onPick }: Props) {
  const sender = kind === "sender", field = variant === "field";
  const menu = t(L, sender ? "console.sitePick.menuSender" : "console.sitePick.menuSite");
  const allSub = t(L, "console.sitePick.allSub", { n: items.length });
  const cur = current === "all" ? { name: t(L, "console.sitePick.all"), sub: allSub } : current;
  return (
    <Popover className={field ? "qsp qsp-full" : "qsp"} open={open}
      summary={<summary className={field ? "qsp-b qsp-field" : "qsp-b"} aria-label={t(L, "console.sitePick.aria", { menu, name: cur.name })} aria-haspopup="menu">
        {current === "all" ? <AllFav /> : <Fav src={current.icon} name={current.name} />}
        <span className="qsp-n">{cur.name}</span>{cur.sub && <small>{cur.sub}</small>}<span className="qsp-cv"><Icon name="down" /></span>
      </summary>}>
      <div className="qsp-m" role="menu" aria-label={menu}>
        <span className="qsp-h">{menu}</span>
        {all && <>
          <Link className="qsp-i" role="menuitem" href={all.href} aria-current={current === "all" ? "true" : undefined} onClick={all.onPick ? (e) => { e.preventDefault(); all.onPick!(); (e.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open"); } : undefined}><AllFav /><span>{t(L, "console.sitePick.all")}</span><small>{allSub}</small>{current === "all" && <span className="qsp-ck"><Icon name="check" /></span>}</Link>
          <span className="qsp-sep" />
        </>}
        {items.map((s) => {
          const on = current !== "all" && current.key === s.key;
          return <Link key={s.key} className="qsp-i" role="menuitem" href={s.href} aria-current={on ? "true" : undefined} onClick={onPick ? (e) => { e.preventDefault(); onPick(s.key); (e.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open"); } : undefined}><Fav src={s.icon} name={s.name} /><span>{s.name}</span>{s.sub && <small>{s.sub}</small>}{on && <span className="qsp-ck"><Icon name="check" /></span>}</Link>;
        })}
        <span className="qsp-sep" />
        <Link className="qsp-f" href={footHref}>{t(L, sender ? "console.sitePick.footSender" : "console.sitePick.footSite")}</Link>
      </div>
    </Popover>
  );
}
