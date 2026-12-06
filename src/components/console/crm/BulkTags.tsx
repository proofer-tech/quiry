"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { t, type Locale } from "@/lib/i18n";
import { useConsoleAction } from "@/hooks/useConsoleAction";
import Icon from "../Icon";

type Tag = { id: string; name: string; color: string };
type Row = { id: string; tags: string[] };

// 고객 목록 여러 명 선택: 표의 input[data-sel](행), input[data-sel-all](머리글)을 위임으로 받아 고른 id 를 모으고,
// 고른 고객이 있으면 위에 막대(태그 달기, 태그 빼기, 선택 해제)를 띄운다. 저장은 contact-tags 에 contact_ids 로 한 번에 보낸다.
// ponytail: 선택은 현재 표(최대 300행)만. 필터를 바꿔 다시 그려지면 선택은 DOM 과 함께 초기화된다.
export default function BulkTags({ ws, locale, rows, tags, before, children }: { ws: string; locale: Locale; rows: Row[]; tags: Tag[]; before: ReactNode; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const [sel, setSel] = useState<string[]>([]);
  const [mode, setMode] = useState<"add" | "remove" | null>(null);
  const [q, setQ] = useState("");
  const { pending, error, clear, call } = useConsoleAction();

  const sync = () => {
    const el = box.current!;
    const on = [...el.querySelectorAll<HTMLInputElement>("input[data-sel]:checked")].map((i) => i.dataset.sel!);
    el.querySelectorAll<HTMLInputElement>("input[data-sel]").forEach((i) => i.closest("tr")?.classList.toggle("on", i.checked));
    const all = el.querySelector<HTMLInputElement>("input[data-sel-all]");
    if (all) { const n = el.querySelectorAll("input[data-sel]").length; all.checked = n > 0 && on.length === n; all.indeterminate = on.length > 0 && on.length < n; }
    setSel(on);
    if (!on.length) { setMode(null); setQ(""); }
  };
  const change = (e: React.ChangeEvent<HTMLDivElement>) => {
    const i = e.target as HTMLInputElement;
    if (i.dataset.selAll !== undefined) box.current!.querySelectorAll<HTMLInputElement>("input[data-sel]").forEach((x) => { x.checked = i.checked; });
    else if (i.dataset.sel === undefined) return;
    sync();
  };
  const clearSel = () => { box.current!.querySelectorAll<HTMLInputElement>("input[data-sel],input[data-sel-all]").forEach((x) => { x.checked = false; }); sync(); };
  useEffect(() => { if (mode) input.current?.focus(); }, [mode]);

  const byId = new Map(rows.map((r) => [r.id, r.tags]));
  const count = (tag: string) => sel.filter((id) => byId.get(id)?.includes(tag)).length;
  const key = q.trim().toLowerCase();
  const list = tags.filter((x) => x.name.toLowerCase().includes(key) && (mode === "add" || count(x.id) > 0));
  const exact = tags.find((x) => x.name.toLowerCase() === key);
  const send = (body: { add?: string[]; remove?: string[] }) => call(ws, "contact-tags", { contact_ids: sel, ...body }, { refresh: true, onDone: () => { setQ(""); setMode(null); } });
  const add = (x: Tag) => { if (count(x.id) < sel.length) send({ add: [x.name] }); };
  const pick = (x: Tag) => (mode === "add" ? add(x) : send({ remove: [x.id] }));
  const open = (m: "add" | "remove") => { clear(); setQ(""); setMode(mode === m ? null : m); };
  const title = t(locale, mode === "remove" ? "console.contacts.bulk.removeTitle" : "console.contacts.bulk.addTitle", { n: sel.length });

  return (
    <div ref={box} className="q-bulk-scope" onChange={change} onKeyDown={(k) => { if (mode && k.key === "Escape") { k.stopPropagation(); setMode(null); } }}>
      {before}
      {sel.length > 0 && (
        <div className="q-bulk" role="toolbar" aria-label={t(locale, "console.contacts.bulk.label")}>
          <b>{t(locale, "console.contacts.bulk.selected", { n: sel.length })}</b>
          <span className="q-bulk-pop">
            <button type="button" className={`q-btn outline sm${mode === "add" ? " on" : ""}`} aria-expanded={mode === "add"} onClick={() => open("add")}><Icon name="plus" />{t(locale, "console.contacts.bulk.add")}</button>
            <button type="button" className={`q-btn outline sm${mode === "remove" ? " on" : ""}`} aria-expanded={mode === "remove"} onClick={() => open("remove")}>{t(locale, "console.contacts.bulk.remove")}</button>
            {mode && (
              <div className="q-tpop" role="dialog" aria-label={title}>
                <input ref={input} className="q-input sm" value={q} maxLength={40} placeholder={t(locale, "console.contactTags.placeholder")} aria-label={t(locale, "console.contactTags.placeholder")}
                  onChange={(x) => { setQ(x.target.value); clear(); }}
                  onKeyDown={(k) => { if (k.key !== "Enter" || !key || pending) return; k.preventDefault(); if (mode === "add") { if (exact) add(exact); else send({ add: [q.trim()] }); } else if (list[0]) pick(list[0]); }} />
                {mode === "add" && key && !exact && <button type="button" className="q-pop-item new" disabled={pending} onClick={() => send({ add: [q.trim()] })}><Icon name="plus" />{t(locale, "console.contacts.bulk.create", { name: q.trim() })}</button>}
                {list.map((x) => {
                  const n = count(x.id);
                  return (
                    <button key={x.id} type="button" className="q-pop-item q-tpop-it" disabled={pending} onClick={() => pick(x)}>
                      {mode === "add" && <span className={`q-cb${n === sel.length ? " on" : n ? " part" : ""}`} aria-hidden="true">{n === sel.length ? <Icon name="check" /> : n > 0 && <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><path d="M6 12h12" /></svg>}</span>}
                      <span className={`q-tdot ${x.color}`} aria-hidden="true" /><span>{x.name}</span>
                      <span className="n">{n === sel.length ? t(locale, "console.contacts.bulk.all", { n }) : n || ""}</span>
                    </button>
                  );
                })}
                {list.length === 0 && !(mode === "add" && key) && <span className="q-muted q-tpop-none">{t(locale, "console.contacts.bulk.none")}</span>}
              </div>
            )}
          </span>
          <button type="button" className="q-btn ghost sm end" onClick={clearSel}>{t(locale, "console.contacts.bulk.clear")}</button>
          {error && <span className="q-muted" role="alert">{error}</span>}
        </div>
      )}
      {children}
    </div>
  );
}
