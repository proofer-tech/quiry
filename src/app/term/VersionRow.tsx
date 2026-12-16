"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Mode = "modal" | "layer" | "inline";
type T = { view: string; modal: string; layer: string; inline: string; page: string; close: string };

// 버전 표 한 행. 원문 보기 메뉴에서 고객 사이트 공유 모듈(public/m/term.js)과 같은 iframe 껍데기(?embed=)를 콘솔 위에 띄운다.
// inline 은 모듈이 페이지 안에 끼우는 모양이라 콘솔에서는 폭 640 카드로 띄운다.
export default function VersionRow({ url, T, children }: { url: string; T: T; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ right: number; top?: number; bottom?: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const host = () => (btn.current?.closest(".qw") as HTMLElement | null) ?? document.body;
  const menu = open;
  const [mode, setMode] = useState<Mode | null>(null);
  const [h, setH] = useState(420);
  const ifr = useRef<HTMLIFrameElement>(null);
  const emb = (m: Mode) => `${url}?embed=${m === "modal" ? "1" : m}`;

  const close = (focus = false) => { setOpen(false); if (focus) btn.current?.focus(); };
  // 버튼 기준 좌표 계산: 아래 공간이 모자라면 위로 펼친다. 스크롤과 리사이즈에서도 다시 계산한다.
  const place = () => {
    const b = btn.current; if (!b) return;
    const r = b.getBoundingClientRect(), ph = pop.current?.offsetHeight ?? 160;
    const right = window.innerWidth - r.right;
    setPos(r.bottom + 4 + ph > window.innerHeight && r.top - 4 - ph >= 0 ? { right, bottom: window.innerHeight - r.top + 4 } : { right, top: r.bottom + 4 });
  };
  useLayoutEffect(() => { if (open) place(); }, [open]);
  useEffect(() => { if (open) pop.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus(); }, [open, pos !== null]);

  useEffect(() => {
    if (!open && !mode) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { if (mode) setMode(null); else close(true); } };
    const msg = (e: MessageEvent) => {
      const d = e.data;
      if (!mode || e.source !== ifr.current?.contentWindow || !d || d.quiry !== true) return;
      if (d.type === "term-close") setMode(null);
      else if (d.type === "term-height" && d.h > 0) setH(d.h);
    };
    document.addEventListener("keydown", key);
    window.addEventListener("message", msg);
    if (open) { window.addEventListener("scroll", place, true); window.addEventListener("resize", place); }
    return () => { document.removeEventListener("keydown", key); window.removeEventListener("message", msg); window.removeEventListener("scroll", place, true); window.removeEventListener("resize", place); };
  }, [open, mode]);

  const arrow = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const it = Array.from(pop.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? []);
    const i = it.indexOf(document.activeElement as HTMLElement);
    it[(i + (e.key === "ArrowDown" ? 1 : -1) + it.length) % it.length]?.focus();
  };

  const pick = (m: Mode) => { setOpen(false); setH(420); setMode(m); };
  return (<>
    <tr>{children}<td className="td-r">
      <button ref={btn} type="button" className="sd-btn ghost xs" aria-haspopup="menu" aria-expanded={!!menu} onClick={() => { setPos(null); setOpen(!open); }}>{T.view}</button>
      {menu && createPortal(<>
        <div className="td-scrim" onClick={() => close(true)} />
        <div ref={pop} className="q-pop td-vmenu" role="menu" onKeyDown={arrow} style={{ ...pos, right: pos?.right ?? 0, visibility: pos ? undefined : "hidden" }}>
          {(["modal", "layer", "inline"] as const).map((m) => <button key={m} type="button" role="menuitem" className="q-pop-item" onClick={() => pick(m)}>{T[m]}</button>)}
          <a role="menuitem" className="q-pop-item" href={url} target="_blank" rel="noopener" onClick={() => setOpen(false)}>{T.page}</a>
        </div>
      </>, host())}
      {mode && createPortal(
      <div className={`td-ov ${mode}`} role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) setMode(null); }}>
        <div className="td-ovc">
          {mode === "inline" && <button type="button" className="sd-btn ghost xs td-ovx" onClick={() => setMode(null)}>{T.close}</button>}
          <iframe ref={ifr} title="quiry" src={emb(mode)} style={mode === "inline" ? { height: h } : undefined} />
        </div>
      </div>
    , host())}
    </td></tr>
  </>);
}
