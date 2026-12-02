"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { t, type Locale } from "@/lib/i18n";
import Icon from "./Icon";

export type Opt = { value: string; label: string; n?: number };
export type Group = { key: string; label: string; multi?: boolean; seg?: boolean; allLabel?: string; find?: string; caption?: string; head?: Opt[]; options: Opt[]; wide?: boolean };

// 고객 상세 문의 탭, 활동 탭의 검색과 필터 줄(시안 ConsoleContactDetailConvs, ConsoleContactDetailActivity).
// 조건은 주소에 남긴다. 바뀌면 바로 이동하고, 검색어는 입력이 멈춘 뒤에 이동한다.
export default function ListFilterBar({ locale: L, tab, params, searchLabel, placeholder, groups }: { locale: Locale; tab: string; params: Record<string, string>; searchLabel: string; placeholder: string; groups: Group[] }) {
  const router = useRouter();
  const path = usePathname();
  const [q, setQ] = useState(params.q ?? "");
  const [open, setOpen] = useState<string | null>(null);
  const [find, setFind] = useState("");
  const bar = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => setQ(params.q ?? ""), [params.q]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!bar.current?.contains(e.target as Node)) setOpen(null); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); };
    document.addEventListener("mousedown", away); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", key); };
  }, [open]);
  const go = (next: Record<string, string>) => {
    const p = new URLSearchParams({ tab });
    Object.entries(next).forEach(([k, v]) => { if (v) p.set(k, v); });
    router.replace(`${path}?${p.toString()}`, { scroll: false });
  };
  const sel = (g: Group) => (params[g.key] ? params[g.key].split(",") : []);
  const pick = (g: Group, v: string) => {
    const cur = sel(g);
    const nx = g.multi ? (cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]) : v ? [v] : [];
    go({ ...params, [g.key]: nx.join(",") });
    if (!g.multi) { setOpen(null); setFind(""); }
  };
  const value = (g: Group) => {
    const cur = sel(g);
    if (!cur.length) return g.allLabel ?? t(L, "common.all");
    const all = [...(g.head ?? []), ...g.options];
    return cur.length > 1 ? t(L, "console.listFilter.count", { n: String(cur.length) }) : all.find((o) => o.value === cur[0])?.label ?? cur[0];
  };
  return (
    <div className="q-lfbar" role="search" aria-label={searchLabel} ref={bar}>
      <label className="q-search">
        <Icon name="search" /><span className="sr-only">{searchLabel}</span>
        <input type="search" value={q} placeholder={placeholder}
          onChange={(e) => { setQ(e.target.value); clearTimeout(timer.current); const v = e.target.value; timer.current = setTimeout(() => go({ ...params, q: v }), 400); }}
          onKeyDown={(e) => { if (e.key === "Enter") { clearTimeout(timer.current); go({ ...params, q }); } }} />
      </label>
      {groups.map((g) => {
        const cur = sel(g);
        if (g.seg) return (
          <div key={g.key} className="q-fseg" role="group" aria-label={g.label}>
            {[{ value: "", label: g.allLabel ?? t(L, "common.all") }, ...g.options].map((o) => <button key={o.value} type="button" aria-pressed={o.value ? cur.includes(o.value) : !cur.length} onClick={() => go({ ...params, [g.key]: o.value })}>{o.label}{o.n !== undefined && <span className="n">{o.n}</span>}</button>)}
          </div>
        );
        const shown = [...(g.head ?? []), ...g.options].filter((o) => !find.trim() || open !== g.key || o.label.toLowerCase().includes(find.trim().toLowerCase()));
        return (
          <span key={g.key} className="fw">
            <button type="button" className={`q-lfb${cur.length ? " set" : ""}`} aria-haspopup="listbox" aria-expanded={open === g.key} onClick={() => { setOpen(open === g.key ? null : g.key); setFind(""); }}>{g.label}<span className="v">{value(g)}</span><Icon name="chevronDown" /></button>
            {open === g.key && (
              <div className="q-lfdd" role="listbox" aria-label={g.label} aria-multiselectable={g.multi || undefined} style={g.wide ? { minWidth: 300 } : undefined}>
                {g.find && <label className="dsr"><input type="text" autoFocus placeholder={g.find} aria-label={g.find} value={find} onChange={(e) => setFind(e.target.value)} /></label>}
                {g.caption && <div className="cap">{g.caption}</div>}
                {!g.multi && <label className="o"><input type="radio" name={g.key} checked={!cur.length} onChange={() => pick(g, "")} />{g.allLabel ?? t(L, "common.all")}</label>}
                {shown.map((o, i) => (
                  <span key={o.value}>
                    {i === (g.head ?? []).length && i > 0 && <div className="sep" />}
                    <label className="o" role="option" aria-selected={cur.includes(o.value)}>
                      <input type={g.multi ? "checkbox" : "radio"} name={g.key} checked={cur.includes(o.value)} onChange={() => pick(g, o.value)} />{o.label}{o.n !== undefined && <span className="n">{o.n}</span>}
                    </label>
                  </span>
                ))}
                {g.multi && <button type="button" className="o all" onClick={() => go({ ...params, [g.key]: sel(g).length === g.options.length ? "" : g.options.map((o) => o.value).join(",") })}>{t(L, "console.listFilter.selectAll")}</button>}
              </div>
            )}
          </span>
        );
      })}
    </div>
  );
}
