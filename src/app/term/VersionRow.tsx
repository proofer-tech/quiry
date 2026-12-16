"use client";
import { useEffect, useRef, useState } from "react";

type Mode = "modal" | "layer" | "inline";
type T = { view: string; modal: string; layer: string; inline: string; page: string; close: string };

// 버전 표 한 행. 원문 보기 메뉴에서 고객 사이트 공유 모듈(public/m/term.js)과 같은 iframe 껍데기(?embed=)를 콘솔 위에 띄운다.
// inline 은 모듈이 페이지 안에 끼우는 모양이라 콘솔에서는 폭 640 카드로 띄운다.
export default function VersionRow({ url, T, children }: { url: string; T: T; children: React.ReactNode }) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [h, setH] = useState(420);
  const ifr = useRef<HTMLIFrameElement>(null);
  const emb = (m: Mode) => `${url}?embed=${m === "modal" ? "1" : m}`;

  useEffect(() => {
    if (!menu && !mode) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { if (mode) setMode(null); else setMenu(null); } };
    const msg = (e: MessageEvent) => {
      const d = e.data;
      if (!mode || e.source !== ifr.current?.contentWindow || !d || d.quiry !== true) return;
      if (d.type === "term-close") setMode(null);
      else if (d.type === "term-height" && d.h > 0) setH(d.h);
    };
    const away = () => setMenu(null);
    document.addEventListener("keydown", key);
    window.addEventListener("message", msg);
    if (menu) { window.addEventListener("scroll", away, true); window.addEventListener("resize", away); }
    return () => { document.removeEventListener("keydown", key); window.removeEventListener("message", msg); window.removeEventListener("scroll", away, true); window.removeEventListener("resize", away); };
  }, [menu, mode]);

  const pick = (m: Mode) => { setMenu(null); setH(420); setMode(m); };
  return (<>
    <tr>{children}<td className="td-r">
      <button type="button" className="sd-btn ghost xs" aria-haspopup="menu" aria-expanded={!!menu} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMenu(menu ? null : { x: window.innerWidth - r.right, y: r.bottom + 4 }); }}>{T.view}</button>
      {menu && <>
        <div className="td-scrim" onClick={() => setMenu(null)} />
        <div className="q-pop td-vmenu" role="menu" style={{ top: menu.y, right: menu.x }}>
          {(["modal", "layer", "inline"] as const).map((m) => <button key={m} type="button" role="menuitem" className="q-pop-item" onClick={() => pick(m)}>{T[m]}</button>)}
          <a role="menuitem" className="q-pop-item" href={url} target="_blank" rel="noopener" onClick={() => setMenu(null)}>{T.page}</a>
        </div>
      </>}
      {mode && (
      <div className={`td-ov ${mode}`} role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) setMode(null); }}>
        <div className="td-ovc">
          {mode === "inline" && <button type="button" className="sd-btn ghost xs td-ovx" onClick={() => setMode(null)}>{T.close}</button>}
          <iframe ref={ifr} title="quiry" src={emb(mode)} style={mode === "inline" ? { height: h } : undefined} />
        </div>
      </div>
    )}
    </td></tr>
  </>);
}
