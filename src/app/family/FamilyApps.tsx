"use client";
import { useState, useTransition } from "react";
import { toggleFavoriteAction } from "@/app/favorites/actions";
import type { AppId } from "@/lib/app-favorites";

export type PortalApp = { id: AppId; name: string; desc: string; icon: React.ReactNode; bg: string; fg: string; host: string;
  status?: "base" | "on" | "off"; href: string; fav?: boolean; locked?: boolean };
export type PortalText = { base: string; on: string; off: string; open: string; enable: string; more: string; lock: string; add: string; remove: string; addTip: string; removeTip: string; fail: string };

const STAR = (on: boolean) => <svg viewBox="0 0 24 24" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true"><path d="m12 2.8 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17l-5.6 3 1.1-6.2L3 9.4l6.2-.9z" /></svg>;

// 포털의 앱 카드 목록. ws 가 있으면 로그인한 모습(상태, 별, 열기), 없으면 방문자 모습(자세히 보기).
// 별은 서버 액션이 저장하고 레이아웃을 다시 그리게 해서 레일 즐겨찾기가 바로 바뀐다.
export default function FamilyApps({ ws, apps, text, label }: { ws?: string; apps: PortalApp[]; text: PortalText; label: string }) {
  const [fav, setFav] = useState<AppId[]>(() => apps.filter((a) => a.fav).map((a) => a.id));
  const [err, setErr] = useState(false);
  const [, start] = useTransition();
  const toggle = (id: AppId, on: boolean) => {
    if (!ws) return;
    setErr(false);
    setFav((f) => (on ? [...f, id] : f.filter((x) => x !== id))); // 먼저 바꾸고 서버가 돌려준 목록으로 맞춘다
    start(async () => {
      const r = await toggleFavoriteAction(ws, id, on);
      if (r.ok) setFav(r.favorites); else { setErr(true); setFav((f) => (on ? f.filter((x) => x !== id) : [...f, id])); }
    });
  };
  return (
    <>
      <section className="fp-grid" aria-label={label}>
        {apps.map((a) => {
          const on = fav.includes(a.id);
          return (
            <article className="fp-app" key={a.id}>
              <div className="fp-hd">
                <span className="fp-ic" style={{ background: a.bg, color: a.fg }}>{a.icon}</span>
                <span className="fp-nm">
                  <b>{a.name}
                    {ws && a.locked && <span className="fp-fav on lock" role="img" tabIndex={0} aria-label={text.lock} title={text.lock}>{STAR(true)}</span>}
                    {ws && a.fav !== undefined && !a.locked && a.status !== "off" && (
                      <button type="button" className={`fp-fav${on ? " on" : ""}`} aria-pressed={on} aria-label={(on ? text.remove : text.add).replace("{app}", a.name)} title={on ? text.removeTip : text.addTip} onClick={() => toggle(a.id, !on)}>{STAR(on)}</button>
                    )}
                  </b>
                  <small>{a.host}</small>
                </span>
              </div>
              <p>{a.desc}</p>
              <div className="fp-ft">
                {ws ? <span className={`fp-chip ${a.status}`}>{text[a.status ?? "base"]}</span> : <span className="fp-note">{a.host}</span>}
                <span className="fp-sp" />
                <a className={`fp-btn sm${ws && a.status !== "off" ? "" : " out"}`} href={a.href}>{ws ? (a.status === "off" ? text.enable : text.open) : text.more}</a>
              </div>
            </article>
          );
        })}
      </section>
      {err && <p className="fp-note" role="alert">{text.fail}</p>}
    </>
  );
}
