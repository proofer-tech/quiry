"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { advancedCount, inboxParams, SEARCH_IN, type InboxQuery, type InboxStatus } from "@/lib/inbox-filter";
import { t, type Locale } from "@/lib/i18n";
import Icon from "./Icon";

type Facets = { total: number; status: Record<string, number>; site: Record<string, number>; none: number };
type Site = { id: string; name: string };
type Member = { id: string; name: string | null; email: string };
const STATUS: [InboxStatus, string][] = [["open", "console.common.status.open"], ["snoozed", "console.common.status.snoozed"], ["closed", "console.common.status.closed"]];
const PERIODS = ["today", "7", "30", "90", "custom"] as const;
const FLAGS = ["unread", "attach", "ai", "note", "imported"] as const;

// 받은 문의 검색창 옆 상세 필터 버튼과 다이얼로그(시안 CmpInboxSearch, ConsoleInboxFilter).
// 적용하면 조건을 주소에 담아 이동한다. 항목 옆 숫자와 '결과 N건'은 다른 조건을 건 상태로 서버에서 센다.
export default function InboxFilter({ locale: L, ws, view, query, sites, members, me }: { locale: Locale; ws: string; view: string; query: InboxQuery; sites: Site[]; members: Member[]; me: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState<InboxQuery>(query);
  const [facets, setFacets] = useState<Facets | null>(null);
  const [find, setFind] = useState("");
  const [lit, setLit] = useState(0);
  const dlg = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const n = advancedCount(query);
  const st = q.statuses.length ? q.statuses : ["open" as InboxStatus];
  const qs = useMemo(() => new URLSearchParams({ f: view, ...inboxParams({ ...q, statuses: st }) }).toString(), [q, view]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    const ac = new AbortController();
    const id = setTimeout(() => { fetch(`/api/console/${ws}/inbox-count?${qs}`, { signal: ac.signal }).then((r) => (r.ok ? r.json() : null)).then((d) => d && setFacets(d)).catch(() => {}); }, 250);
    return () => { clearTimeout(id); ac.abort(); };
  }, [open, qs, ws]);
  useEffect(() => {
    if (!open) return;
    dlg.current?.querySelector<HTMLElement>("input")?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });
  const close = () => { setOpen(false); opener.current?.focus(); };
  const set = (p: Partial<InboxQuery>) => setQ((x) => ({ ...x, ...p }));
  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const nameOf = (id: string) => { const m = members.find((x) => x.id === id); return m ? m.name ?? m.email : id; };
  const hits = find.trim() ? members.filter((m) => !q.assignees.includes(m.id) && `${m.name ?? ""} ${m.email}`.toLowerCase().includes(find.trim().toLowerCase())).slice(0, 8) : [];
  const picked = q.assignees.filter((a) => a !== "me" && a !== "none");
  const apply = () => { setOpen(false); router.push(`/console/${ws}/inbox?${new URLSearchParams({ f: view, ...inboxParams({ ...q, statuses: st }) }).toString()}`); };
  const reset = () => setQ({ ...q, in: ["m", "c"], statuses: [], reply: "", sites: [], assignees: [], period: "", from: "", to: "", unread: false, attach: false, ai: false, note: false, imported: false });
  const Chip = ({ on, onClick, children, num }: { on: boolean; onClick: () => void; children: React.ReactNode; num?: number }) => (
    <button type="button" className={`q-fchip${on ? " on" : ""}`} aria-pressed={on} onClick={onClick}>{on && <Icon name="check" />}{children}{num !== undefined && <span className="n">{num}</span>}</button>
  );
  return (
    <>
      <button ref={opener} type="button" className="q-fbtn" data-on={n > 0} aria-haspopup="dialog" aria-label={n > 0 ? t(L, "console.inboxFilter.openOn", { n: String(n) }) : t(L, "console.inboxFilter.open")} onClick={() => { setQ(query); setFacets(null); setOpen(true); }}>
        <Icon name="sliders" />{n > 0 && <span className="bd" aria-hidden="true">{n}</span>}
      </button>
      {open && (
        <>
          <div className="q-scrim" aria-hidden="true" onClick={close} />
          <section ref={dlg} className="q-dialog q-fdlg" role="dialog" aria-modal="true" aria-labelledby="q-fdt">
            <span className="q-dialog-grab" aria-hidden="true" />
            <header className="q-dialog-head"><h2 id="q-fdt">{t(L, "console.inboxFilter.title")}</h2><button type="button" className="q-icon-btn" aria-label={t(L, "console.inboxFilter.close")} onClick={close}><Icon name="x" /></button></header>
            <div className="q-fbody">
              <div className="q-frow" role="group" aria-labelledby="qf1"><span className="l" id="qf1">{t(L, "console.inboxFilter.queryLabel")}</span><div className="c">
                <input className="q-input" type="search" value={q.q} aria-label={t(L, "console.inboxFilter.queryLabel")} onChange={(e) => set({ q: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") apply(); }} />
                <div className="sub">{t(L, "console.inboxFilter.searchIn")}{SEARCH_IN.map((k) => <Chip key={k} on={q.in.includes(k)} onClick={() => set({ in: q.in.length === 1 && q.in[0] === k ? q.in : toggle(q.in, k) })}>{t(L, `console.inboxFilter.in.${k}`)}</Chip>)}</div>
              </div></div>
              <div className="q-frow" role="group" aria-labelledby="qf2"><span className="l" id="qf2">{t(L, "console.inboxFilter.status")}</span><div className="c">
                {STATUS.map(([k, key]) => <Chip key={k} on={st.includes(k)} num={facets?.status[k]} onClick={() => set({ statuses: st.length === 1 && st[0] === k ? st : toggle(st, k) })}>{t(L, key)}</Chip>)}
              </div></div>
              <div className="q-frow" role="group" aria-labelledby="qf3"><span className="l" id="qf3">{t(L, "console.inboxFilter.reply")}</span><div className="c">
                <div className="q-fseg" role="group" aria-label={t(L, "console.inboxFilter.reply")}>
                  {(["", "need", "done"] as const).map((k) => <button key={k} type="button" aria-pressed={q.reply === k} onClick={() => set({ reply: k })}>{t(L, `console.inboxFilter.reply.${k || "all"}`)}</button>)}
                </div><span className="hint">{t(L, "console.inboxFilter.reply.hint")}</span>
              </div></div>
              {sites.length > 0 && <div className="q-frow" role="group" aria-labelledby="qf4"><span className="l" id="qf4">{t(L, "console.inboxFilter.sites")}</span><div className="c">
                {sites.map((s) => <Chip key={s.id} on={q.sites.includes(s.id)} num={facets?.site[s.id]} onClick={() => set({ sites: toggle(q.sites, s.id) })}>{s.name}</Chip>)}
              </div></div>}
              <div className="q-frow" role="group" aria-labelledby="qf5"><span className="l" id="qf5">{t(L, "console.inboxFilter.assignee")}</span><div className="c">
                <Chip on={q.assignees.includes("me")} onClick={() => set({ assignees: toggle(q.assignees, "me") })}>{t(L, "console.inboxFilter.me")}</Chip>
                <Chip on={q.assignees.includes("none")} num={facets?.none} onClick={() => set({ assignees: toggle(q.assignees, "none") })}>{t(L, "console.inboxFilter.none")}</Chip>
                <div className="q-fpick" onClick={(e) => e.currentTarget.querySelector("input")?.focus()}>
                  <Icon name="search" />
                  {picked.map((id) => <span key={id} className="tok">{nameOf(id)}<button type="button" aria-label={t(L, "console.inboxFilter.removeMember", { name: nameOf(id) })} onClick={() => set({ assignees: q.assignees.filter((a) => a !== id) })}><Icon name="x" /></button></span>)}
                  <input type="text" role="combobox" aria-expanded={hits.length > 0} aria-controls="q-fm" aria-autocomplete="list" aria-activedescendant={hits[lit] ? `q-fm-${hits[lit].id}` : undefined} placeholder={t(L, "console.inboxFilter.findMember")} aria-label={t(L, "console.inboxFilter.findMemberLabel")} value={find}
                    onChange={(e) => { setFind(e.target.value); setLit(0); }}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowDown") { e.preventDefault(); setLit((x) => Math.min(x + 1, hits.length - 1)); }
                      else if (e.key === "ArrowUp") { e.preventDefault(); setLit((x) => Math.max(x - 1, 0)); }
                      else if (e.key === "Enter" && hits[lit]) { e.preventDefault(); e.stopPropagation(); set({ assignees: [...q.assignees, hits[lit].id] }); setFind(""); }
                      else if (e.key === "Backspace" && !find && picked.length) set({ assignees: q.assignees.filter((a) => a !== picked.at(-1)) });
                    }} />
                  {find.trim() && <ul id="q-fm" role="listbox" className="opts">
                    {hits.length === 0 && <li className="none">{t(L, "console.inboxFilter.noMember")}</li>}
                    {hits.map((m, i) => <li key={m.id} id={`q-fm-${m.id}`} role="option" aria-selected={i === lit} onMouseDown={(e) => { e.preventDefault(); set({ assignees: [...q.assignees, m.id] }); setFind(""); }}>{m.name ?? m.email}{m.name && <small>{m.email}</small>}</li>)}
                  </ul>}
                </div>
              </div></div>
              <div className="q-frow" role="group" aria-labelledby="qf6"><span className="l" id="qf6">{t(L, "console.inboxFilter.period")}</span><div className="c">
                <select className="q-fsel" aria-label={t(L, "console.inboxFilter.by")} value={q.dateBy} onChange={(e) => set({ dateBy: e.target.value as "last" | "start" })}><option value="last">{t(L, "console.inboxFilter.by.last")}</option><option value="start">{t(L, "console.inboxFilter.by.start")}</option></select>
                {PERIODS.map((p) => <Chip key={p} on={q.period === p} onClick={() => set({ period: q.period === p ? "" : p })}>{t(L, `console.inboxFilter.p.${p}`)}</Chip>)}
                {q.period === "custom" && <span className="range"><input type="date" className="q-fsel" aria-label={t(L, "console.inboxFilter.from")} value={q.from} onChange={(e) => set({ from: e.target.value })} />~<input type="date" className="q-fsel" aria-label={t(L, "console.inboxFilter.to")} value={q.to} onChange={(e) => set({ to: e.target.value })} /></span>}
              </div></div>
              <div className="q-frow" role="group" aria-labelledby="qf7"><span className="l" id="qf7">{t(L, "console.inboxFilter.more")}</span><div className="c">
                {FLAGS.map((k) => <label key={k} className="q-fcb"><input type="checkbox" checked={q[k]} onChange={(e) => set({ [k]: e.target.checked })} />{t(L, `console.inboxFilter.${k}`)}</label>)}
              </div></div>
            </div>
            <footer className="q-ffoot"><button type="button" className="reset" onClick={reset}>{t(L, "console.inboxFilter.clear")}</button><span className="sp" />
              <button type="button" className="q-btn" onClick={apply}>{facets ? t(L, "console.inboxFilter.show", { n: String(facets.total) }) : t(L, "console.inboxFilter.counting")}</button></footer>
          </section>
        </>
      )}
    </>
  );
}
