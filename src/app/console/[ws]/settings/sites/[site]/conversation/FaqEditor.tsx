"use client";
import { useEffect, useRef, useState } from "react";
import { useSaveState } from "@/hooks/useSaveState";
import { SaveStatus } from "@/components/console/SaveStatus";
import { t, type Locale } from "@/lib/i18n";
import { FAQ_A_MAX, FAQ_MAX, FAQ_Q_MAX, type Faq } from "@/lib/widget-faq";

const Svg = ({ d, fill }: { d: string; fill?: boolean }) => (
  <svg viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke={fill ? undefined : "currentColor"} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const GRIP = [[9, 6], [15, 6], [9, 12], [15, 12], [9, 18], [15, 18]];

// 사이트 탭은 InheritSection 이 제목을 그리므로 개수만 보이고, 워크스페이스 화면은 자기 섹션과 제목을 그린다
const Wrap = ({ site, title, count, children }: { site: boolean; title: string; count: string; children: React.ReactNode }) => site
  ? <div style={{ display: "flex", flexDirection: "column", gap: 16 }}><span className="q-muted">{count}</span>{children}</div>
  : <section className="q-sec" aria-labelledby="faq-h"><h2 id="faq-h">{title} <span className="q-muted" style={{ fontWeight: 400 }}>{count}</span></h2>{children}</section>;

// 위젯별 FAQ 편집(widgetId 가 없으면 워크스페이스 기본값). 펼친 항목만 편집하고 순서는 손잡이를 끌거나 위 아래 화살표 키로 바꾼다.
export default function FaqEditor({ ws, widgetId, initial, manage, locale }: { ws: string; widgetId?: string; initial: Faq; manage: boolean; locale: Locale }) {
  const [items, setItems] = useState<Faq>(initial);
  const [open, setOpen] = useState<number | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const { state, save: post, reset } = useSaveState(ws, widgetId ? "widget-faq" : "ws-faq");
  const T = (k: string, v?: Record<string, string | number>) => t(locale, k, v);
  const grips = useRef<(HTMLButtonElement | null)[]>([]);
  const focusAt = useRef<number | null>(null);
  // li key 가 인덱스라 옮긴 뒤 같은 자리의 버튼이 다른 항목이 되므로, 새 자리의 손잡이로 포커스를 옮긴다.
  useEffect(() => { if (focusAt.current !== null) { grips.current[focusAt.current]?.focus(); focusAt.current = null; } }, [items]);
  const full = items.length >= FAQ_MAX;

  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    const n = [...items]; const [x] = n.splice(from, 1); n.splice(to, 0, x);
    setItems(n); setOpen((o) => (o === from ? to : o === to ? (from < to ? to - 1 : to + 1) : o)); reset();
  };
  const edit = (i: number, p: Partial<Faq[number]>) => { setItems(items.map((x, j) => (j === i ? { ...x, ...p } : x))); reset(); };

  const save = () => post<{ faq: Faq }>({ ...(widgetId ? { widget_id: widgetId } : {}), faq: items.filter((x) => x.q.trim() || x.a.trim()) }, (r) => { setItems(r.faq); setOpen(null); });

  return (
    <Wrap site={!!widgetId} title={T("settings.widgets.faqTitle")} count={`${items.length}/${FAQ_MAX}`}>
      {items.length === 0 && <p className="q-muted">{T("settings.widgets.faqEmpty")}</p>}
      {items.length > 0 && (
        <ol className="q-faqbox">
          {items.map((it, i) => (
            <li key={i} className={`q-faqi${open === i ? " open" : ""}`} draggable={manage && drag === i}
              onDragOver={(e) => { if (drag !== null) e.preventDefault(); }}
              onDrop={() => { if (drag !== null) move(drag, i); setDrag(null); }} onDragEnd={() => setDrag(null)}>
              {manage && (
                <button type="button" className="q-grip" ref={(el) => { grips.current[i] = el; }} aria-label={T("settings.widgets.faqReorder", { n: i + 1 })}
                  onMouseDown={() => setDrag(i)} onMouseUp={() => setDrag(null)}
                  onKeyDown={(e) => { if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); const to = i + (e.key === "ArrowUp" ? -1 : 1); if (to >= 0 && to < items.length) { focusAt.current = to; move(i, to); } } }}>
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{GRIP.map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.5" />)}</svg>
                </button>
              )}
              {open === i && manage ? (
                <div className="q-faqed">
                  <label className="q-field" style={{ gap: 6 }}><span className="lb">{T("settings.widgets.faqQuestion")}</span>
                    <input className="q-input" value={it.q} maxLength={FAQ_Q_MAX} onChange={(e) => edit(i, { q: e.target.value })} /></label>
                  <label className="q-field" style={{ gap: 6 }}><span className="lb">{T("settings.widgets.faqAnswer")}</span>
                    <textarea className="q-textarea" style={{ minHeight: 96 }} value={it.a} maxLength={FAQ_A_MAX} onChange={(e) => edit(i, { a: e.target.value })} /></label>
                  <div className="q-faqrow">
                    <span className="cnt">{[...it.a].length}/{FAQ_A_MAX}</span>
                    <button type="button" className="q-btn danger xs" onClick={() => { setItems(items.filter((_, j) => j !== i)); setOpen(null); reset(); }}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" /></svg>{T("common.delete")}
                    </button>
                    <button type="button" className="q-btn outline xs" onClick={() => setOpen(null)}>{T("settings.widgets.faqCollapse")}</button>
                  </div>
                </div>
              ) : (
                <>
                  <button type="button" className="q-faqsum" aria-expanded="false" onClick={() => manage && setOpen(i)}>
                    <b>{it.q || T("settings.widgets.faqUntitled")}</b><small>{it.a}</small>
                  </button>
                  <span className="q-faqchev" aria-hidden="true"><Svg d="m6 9 6 6 6-6" /></span>
                </>
              )}
            </li>
          ))}
        </ol>
      )}
      {manage && (
        <div className="q-actions">
          <button type="button" className="q-btn" disabled={state === "saving"} onClick={save}>{T("common.save")}</button>
          <span className="tipw q-tipr">
            <button type="button" className="q-btn outline" disabled={full} aria-describedby={full ? "faq-tip" : undefined}
              onClick={() => { setItems([...items, { q: "", a: "" }]); setOpen(items.length); reset(); }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>{T("settings.widgets.faqAdd")}
            </button>
            {full && <span className="tip" role="tooltip" id="faq-tip">{T("settings.widgets.faqLimit", { n: FAQ_MAX })}</span>}
          </span>
          <SaveStatus state={state} failKey="settings.widgets.faqSaveFailed" locale={locale} />
        </div>
      )}
    </Wrap>
  );
}
