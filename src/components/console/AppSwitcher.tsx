"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Icon from "./Icon";
import { toggleFavoriteAction } from "@/app/favorites/actions";
import { canToggle, type AppId } from "@/lib/app-favorites";

// 레일의 앱 버튼과 앱 바꾸기 팝오버(시안 CmpAppSwitcher, AppSwitcherOpen). 별을 누르면 서버 액션이 저장하고 레이아웃을 revalidate 해서 레일 즐겨찾기가 새로고침 없이 바뀐다.
type App = { id: AppId; name: string; icon: string; fg: string; bg: string; href: string };
const fill = (s: string, app: string) => s.replace("{app}", app);
const STAR = "m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z";

export default function AppSwitcher({ current, favorites, apps, ws, more, L }: { current: AppId | null; favorites: AppId[]; apps: App[]; ws: string; more: string; L: Record<string, string> }) {
  const [open, setOpen] = useState(false);
  const [favs, setFavs] = useState<AppId[]>(favorites);
  const [err, setErr] = useState(false);
  const [, start] = useTransition();
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => setFavs(favorites), [favorites]);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", down); document.removeEventListener("keydown", esc); };
  }, [open]);

  const toggle = (id: AppId) => {
    const on = !favs.includes(id);
    setErr(false);
    setFavs((f) => (on ? [...f, id] : f.filter((x) => x !== id))); // 먼저 바꾸고 실패하면 서버 값으로 되돌린다
    start(async () => {
      const r = await toggleFavoriteAction(ws, id, on).catch(() => null);
      if (r?.ok) setFavs(r.favorites);
      else { setErr(true); setFavs(favorites); }
    });
  };

  return (
    <span ref={box} className="q-apps">
      <button type="button" className="q-rail-item q-rail-apps" aria-haspopup="dialog" aria-expanded={open} aria-label={L.open} title={L.tip} onClick={() => setOpen((o) => !o)}><Icon name="grid" /><span className="q-rail-label" aria-hidden="true">{L.label}</span></button>
      {open && (
        <div className="q-appsw" role="dialog" aria-label={L.title}>
          <div className="as-h"><b>{L.title}</b><small>{L.hint}</small></div>
          <div className="as-l">
            {apps.map((a) => {
              const lock = !canToggle(a.id), on = favs.includes(a.id);
              return (
                <div key={a.id} className="as-r" aria-current={a.id === current ? "page" : undefined}>
                  <a className="as-o" href={a.href}><span className="as-ic" style={{ background: a.bg, color: a.fg }}><Icon name={a.icon} /></span><span className="as-t">{a.name}</span></a>
                  {lock ? (
                    <span className="as-star lock" role="img" tabIndex={0} aria-label={fill(L.lock, a.name)} title={fill(L.lockTip, a.name)}><Star on /></span>
                  ) : (
                    <button type="button" className={`as-star${on ? " on" : ""}`} aria-pressed={on} aria-label={fill(on ? L.on : L.off, a.name)} onClick={() => toggle(a.id)}><Star on={on} /></button>
                  )}
                </div>
              );
            })}
          </div>
          {err && <p className="as-err" role="alert">{L.fail}</p>}
          <div className="as-f"><small>{L.foot}</small><a className="as-more" href={more}>{L.more}<Icon name="chevronRight" /></a></div>
        </div>
      )}
    </span>
  );
}

function Star({ on }: { on: boolean }) {
  return <svg viewBox="0 0 24 24" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true"><path d={STAR} /></svg>;
}
