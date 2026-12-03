"use client";
// 응답 필터 칩과 '필터 더하기' 팝오버(시안 FormResponses, FormResponsesFilter, FormResponsesFilterVars).
// 조건은 주소가 정본이다. 값을 바꿀 때마다 주소를 갈아 끼우고, 값별 응답 수는 받은 응답으로 여기서 센다.
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Icon from "@/components/console/Icon";
import { REPLIES, STATES, TEXT_OPS, filterParams, matches, parseFilter, show, type FFilter, type FRow, type TextOp } from "@/lib/forms-filter";

export type FQ = { key: string; label: string; kind: string; hidden: boolean; options: string[] };
const EMPTY = "(비어 있음)";
const LESS = 5;
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const md = (s: string) => `${Number(s.slice(5, 7))}. ${Number(s.slice(8, 10))}.`;
const full = (s: string) => `${s.slice(0, 4)}. ${md(s)}`;
const addDays = (s: string, n: number) => ymd(new Date(Date.parse(`${s}T00:00:00Z`) + n * 86_400_000));

function Cal({ from, to, today, onPick }: { from: string; to: string; today: string; onPick: (d: string) => void }) {
  const [m, setM] = useState((to || from || today).slice(0, 7));
  const [y, mo] = m.split("-").map(Number);
  const lead = new Date(Date.UTC(y, mo - 1, 1)).getUTCDay(), days = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const shift = (n: number) => setM(ymd(new Date(Date.UTC(y, mo - 1 + n, 1))).slice(0, 7));
  return (
    <div className="fp-cal" role="grid" aria-label={`${y}년 ${mo}월`}>
      <div className="fp-ch"><button type="button" className="fp-nv" aria-label="이전 달" onClick={() => shift(-1)}><Icon name="chevronLeft" /></button><b>{y}년 {mo}월</b><button type="button" className="fp-nv" aria-label="다음 달" disabled={m >= today.slice(0, 7)} onClick={() => shift(1)}><Icon name="chevronRight" /></button></div>
      <div className="fp-wk">{["일", "월", "화", "수", "목", "금", "토"].map((w) => <span key={w}>{w}</span>)}</div>
      <div className="fp-days">
        {Array.from({ length: lead }, (_, i) => <span key={`o${i}`} className="fp-d out" />)}
        {Array.from({ length: days }, (_, i) => {
          const d = `${m}-${String(i + 1).padStart(2, "0")}`, dis = d > today, st = d === from, en = d === (to || from);
          const inr = from && d > from && d < (to || from);
          return <button key={d} type="button" disabled={dis} onClick={() => onPick(d)}
            className={`fp-d${dis ? " dis" : ""}${inr ? " in" : ""}${st || en ? " pick" : ""}${st ? " st" : ""}${en ? " en" : ""}${d === today ? " today" : ""}`}>{i + 1}</button>;
        })}
      </div>
    </div>
  );
}

export default function FilterBar({ questions, rows, today }: { questions: FQ[]; rows: FRow[]; today: string }) {
  const r = useRouter(), path = usePathname(), sp = useSearchParams();
  const [, go] = useTransition();
  const f = useMemo(() => parseFilter({ all: (k) => sp.getAll(k), keys: () => [...sp.keys()] }), [sp]);
  const live = useRef(f); // 주소가 바뀌기 전에 이어서 누른 값이 앞 값을 덮어쓰지 않게 가장 최근 조건을 쥔다
  useEffect(() => { live.current = f; }, [f]);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("st");
  const [find, setFind] = useState("");
  const [more, setMore] = useState(false);
  const [txt, setTxt] = useState("");
  const [pend, setPend] = useState(""); // 범위 첫 날을 골랐고 끝 날을 기다리는 중
  const box = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const off = (e: Event) => { if (e.type === "keydown" ? (e as KeyboardEvent).key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", off); document.addEventListener("keydown", off);
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", off); };
  }, [open]);

  const commit = (n: FFilter) => {
    live.current = n;
    const q = new URLSearchParams(sp);
    for (const k of [...q.keys()]) if (k === "st" || k === "rp" || k === "cu" || k === "from" || k === "to" || k.startsWith("k.") || k.startsWith("t.")) q.delete(k);
    for (const [k, v] of filterParams(n)) q.append(k, v);
    q.delete("page");
    go(() => r.replace(q.size ? `${path}?${q}` : path));
  };
  const set = (p: Partial<FFilter>) => commit({ ...live.current, ...p });
  const q = (key: string) => questions.find((x) => x.key === key);
  const stLabel = (c: string) => STATES.find(([x]) => x === c)?.[1] ?? c;
  const label = (key: string) => q(key)?.label || key;

  const pick = (t: string) => { setTab(t); setFind(""); setMore(false); setPend(""); setTxt(t.startsWith("q:") ? f.t[t.slice(2)]?.v ?? "" : ""); };
  const openAt = (t: string) => { pick(t); setOpen(true); };
  const tabKey = tab.startsWith("q:") ? tab.slice(2) : "";
  const tq = q(tabKey);
  const isK = !!tq && (tq.kind === "single_choice" || tq.kind === "multi_choice" || tq.hidden);

  const counts = (get: (x: FRow) => string[]) => { const m = new Map<string, number>(); for (const x of rows) for (const v of new Set(get(x))) m.set(v, (m.get(v) ?? 0) + 1); return m; };
  const stN = useMemo(() => counts((x) => [x.state]), [rows]);
  const rpN = useMemo(() => counts((x) => [x.reply]), [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const rpLabel = (c: string) => REPLIES.find(([x]) => x === c)?.[1] ?? c; // eslint-disable-line react-hooks/exhaustive-deps
  const linkedN = useMemo(() => rows.filter((x) => x.linked).length, [rows]);
  const vals = useMemo(() => {
    if (!tq || !isK) return [] as [string, number][];
    const c = counts((row) => { const a = row.answers?.[tabKey]; const l = (Array.isArray(a) ? a.map(String) : [show(a)]).filter((s) => s !== ""); return l.length ? l : [""]; });
    const base = tq.kind === "single_choice" || tq.kind === "multi_choice" ? [...new Set([...tq.options, ...c.keys()])] : [...c.keys()].sort((a, b) => (c.get(b) ?? 0) - (c.get(a) ?? 0));
    return base.filter((v) => v !== "" || c.has("")).sort((a, b) => (a === "") === (b === "") ? 0 : a === "" ? 1 : -1).map((v) => [v, c.get(v) ?? 0] as [string, number]);
  }, [tabKey, rows, isK]); // eslint-disable-line react-hooks/exhaustive-deps

  // 팝오버 아래 '고른 값의 응답 N개': 지금 거른 조건 전체에 맞는 응답 수
  const total = useMemo(() => rows.filter((x) => matches(x, f)).length, [rows, f]);
  const lock = (key: string, v: string) => { const c = live.current.k[key] ?? []; const nx = c.includes(v) ? c.filter((s) => s !== v) : [...c, v]; const k = { ...live.current.k }; if (nx.length) k[key] = nx; else delete k[key]; set({ k }); };
  const setText = (key: string, op: TextOp, v: string) => { const t = { ...live.current.t }; if (v.trim() || op === "empty" || op === "nempty") t[key] = { op, v: v.trim() }; else delete t[key]; set({ t }); };
  const pickDay = (d: string) => { if (!pend) { setPend(d); return; } const [a, b] = d < pend ? [d, pend] : [pend, d]; setPend(""); set({ from: a, to: b }); };
  const preset = (a: string, b: string) => { setPend(""); set({ from: a, to: b }); };
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  const presets: [string, string, string][] = [["오늘", today, today], ["이번 주", addDays(today, -dow), today], ["이번 달", `${today.slice(0, 8)}01`, today], ["지난 30일", addDays(today, -29), today]];

  const chips: { id: string; name: string; val: string }[] = [];
  if (f.st.length) chips.push({ id: "st", name: "대화 상태", val: f.st.map(stLabel).join(", ") });
  if (f.rp) chips.push({ id: "rp", name: "답장", val: rpLabel(f.rp) });
  if (f.cu) chips.push({ id: "cu", name: "quiry 고객", val: f.cu === "linked" ? "고객에 이어진 응답" : "확인 안 된 응답" });
  for (const [k, vs] of Object.entries(f.k)) chips.push({ id: `k.${k}`, name: label(k), val: vs.map((v) => v || EMPTY).join(", ") });
  for (const [k, c] of Object.entries(f.t)) chips.push({ id: `t.${k}`, name: label(k), val: `${TEXT_OPS.find(([o]) => o === c.op)![1]}${c.v ? ` ${c.v}` : ""}` });
  const clear = (id: string) => {
    if (id === "st") set({ st: [] }); else if (id === "rp") set({ rp: "" }); else if (id === "cu") set({ cu: "" });
    else if (id === "date") set({ from: "", to: "" });
    else if (id.startsWith("k.")) { const k = { ...f.k }; delete k[id.slice(2)]; set({ k }); }
    else { const t = { ...f.t }; delete t[id.slice(2)]; set({ t }); }
  };
  const tabOf = (id: string) => (id === "st" || id === "rp" || id === "cu" ? id : `q:${id.slice(2)}`);
  const dateVal = f.from || f.to ? `${full(f.from || f.to)}${f.to && f.to !== f.from ? ` – ${f.to.slice(0, 4) === f.from.slice(0, 4) ? md(f.to) : full(f.to)}` : ""}` : "";

  const range = pend || f.from, rangeTo = pend ? "" : f.to;
  const sel = f.t[tabKey];
  const nothing = (tab === "st" && !f.st.length) || (tab === "rp" && !f.rp) || (tab === "cu" && !f.cu) || (tab === "date" && !f.from && !f.to) || (!!tabKey && !f.k[tabKey] && !f.t[tabKey]);
  const reset = () => clear(tab === "st" || tab === "rp" || tab === "cu" || tab === "date" ? tab : isK ? `k.${tabKey}` : `t.${tabKey}`);
  const tabs: [string, string, string][] = [["st", "대화 상태", ""], ["rp", "답장", ""], ...questions.map((x) => [`q:${x.key}`, x.label || x.key, x.key] as [string, string, string]), ["cu", "quiry 고객", ""], ["date", "제출 날짜", ""]];
  const op = sel?.op ?? "inc";

  return (
    <div className="qr-chips" role="group" aria-label="필터">
      {!f.from && !f.to ? <button type="button" className="qr-fc" onClick={() => openAt("date")}>제출 <b>전체 기간</b><Icon name="chevronDown" /></button>
        : <span className="qr-fc on">제출 <button type="button" className="qr-fcb" onClick={() => openAt("date")}>{dateVal}</button><button type="button" className="qr-fx" aria-label="제출 날짜 필터 지우기" onClick={() => clear("date")}><Icon name="x" /></button></span>}
      {chips.map((c) => (
        <span key={c.id} className="qr-fc on">{c.name} <button type="button" className="qr-fcb" onClick={() => openAt(tabOf(c.id))}>{c.val}</button><button type="button" className="qr-fx" aria-label={`${c.name} 필터 지우기`} onClick={() => clear(c.id)}><Icon name="x" /></button></span>
      ))}
      <span className="qr-fa" ref={box}>
        <button type="button" className="qr-fadd" aria-haspopup="dialog" aria-expanded={open} onClick={() => (open ? setOpen(false) : openAt(tab))}><Icon name="plus" />필터</button>
        {open && (
          <div className="fpop" role="dialog" aria-label="필터 더하기">
            <div className="fl" role="tablist" aria-label="무엇으로 거를지">
              {tabs.map(([id, name, k]) => (
                <button key={id} type="button" className={`fi${tab === id ? " on" : ""}`} role="tab" aria-selected={tab === id} onClick={() => pick(id)}><span>{name}</span>{k && <span className="k">{k}</span>}</button>
              ))}
            </div>
            <div className="fv">
              {tab === "st" && <label className="srch"><Icon name="search" /><span className="sr-only">값 찾기</span><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="값 찾기" /></label>}
              {tab === "st" && STATES.filter(([, name]) => name.includes(find.trim())).map(([c, name]) => (
                <label key={c} className="vi"><input type="checkbox" checked={f.st.includes(c)} onChange={() => set({ st: f.st.includes(c) ? f.st.filter((s) => s !== c) : [...f.st, c] })} /><span className={`dot ${c}`} /><span className="t">{name}</span><span className="n qe-num">{stN.get(c) ?? 0}</span></label>
              ))}
              {tab === "rp" && REPLIES.map(([c, name]) => (
                <label key={c} className="vi"><input type="radio" name="rp" checked={f.rp === c} onChange={() => set({ rp: f.rp === c ? "" : c })} onClick={() => f.rp === c && set({ rp: "" })} /><span className="t">{name}</span><span className="n qe-num">{rpN.get(c) ?? 0}</span></label>
              ))}
              {tab === "cu" && ([["", "전체", rows.length, ""], ["linked", "고객에 이어진 응답", linkedN, "회원 ID나 인증한 연락처로 확인"], ["unverified", "확인 안 된 응답", rows.length - linkedN, ""]] as [string, string, number, string][]).map(([v, name, n, sub]) => (
                <label key={v} className="vi"><input type="radio" name="cu" checked={f.cu === v} onChange={() => set({ cu: v as FFilter["cu"] })} /><span className="t">{name}{sub && <small>{sub}</small>}</span><span className="n qe-num">{n}</span></label>
              ))}
              {tab === "date" && <>
                <div className="pre">{presets.map(([name, a, b]) => <button key={name} type="button" className={`pc${f.from === a && f.to === b ? " on" : ""}`} onClick={() => preset(a, b)}>{name}</button>)}</div>
                <div className="rngf"><Icon name="calendar" /><span className="qe-num">{range ? full(range) : "시작"}</span><span className="to">–</span><span className="qe-num">{rangeTo ? md(rangeTo) : pend ? "끝 날짜를 골라요" : range ? md(range) : "끝"}</span></div>
                <Cal from={range} to={rangeTo} today={today} onPick={pickDay} />
              </>}
              {isK && tq && <>
                <label className="srch"><Icon name="search" /><span className="sr-only">값 찾기</span><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="값 찾기" /></label>
                {(() => {
                  const l = vals.filter(([v]) => (v || EMPTY).toLowerCase().includes(find.trim().toLowerCase()));
                  const shown = more || find ? l : l.slice(0, LESS);
                  return <>
                    {shown.map(([v, n]) => <label key={v} className="vi"><input type="checkbox" checked={(f.k[tabKey] ?? []).includes(v)} onChange={() => lock(tabKey, v)} /><span className={`t${tq.hidden ? " mono" : ""}`}>{v || EMPTY}</span><span className="n qe-num">{n}</span></label>)}
                    {!more && !find && l.length > LESS && <button type="button" className="more" onClick={() => setMore(true)}>값 {l.length - LESS}개 더 보기</button>}
                    {!l.length && <p className="hint">맞는 값이 없어요.</p>}
                  </>;
                })()}
              </>}
              {tq && !isK && <>
                <div className="cond">
                  <select className="sel" aria-label="조건" value={op} onChange={(e) => setText(tabKey, e.target.value as TextOp, txt)}>{TEXT_OPS.map(([o, n]) => <option key={o} value={o}>{n}</option>)}</select>
                  {op !== "empty" && op !== "nempty" && <input className="txt" aria-label="글" value={txt} onChange={(e) => setTxt(e.target.value)} onBlur={() => setText(tabKey, op, txt)} onKeyDown={(e) => { if (e.key === "Enter") setText(tabKey, op, txt); }} />}
                </div>
                {sel && <p className="hint">{label(tabKey)}{op === "inc" ? `에 '${sel.v}'이 들어간 응답` : op === "eq" ? `이 '${sel.v}'인 응답` : op === "ninc" ? `에 '${sel.v}'이 들어가지 않은 응답` : op === "empty" ? "이 비어 있는 응답" : "이 채워진 응답"}</p>}
              </>}
              <div className="ft"><span>고른 값의 응답 <b className="qe-num">{total}개</b></span><button type="button" className="clr" disabled={nothing} onClick={reset}>지우기</button></div>
            </div>
          </div>
        )}
      </span>
    </div>
  );
}
