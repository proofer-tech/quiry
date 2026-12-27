"use client";
import { useEffect, useRef, useState } from "react";
import PopPanel from "@/components/PopPanel";
import LkIcon from "@/app/link/LkIcon";
import type { AudCond, CondOptions, PickPage, PickRow } from "@/lib/send-audience";
import type { Audience } from "@/lib/send-data";
import { parseEmails } from "./parse-emails";
import { condOptionsAction, legacyPickAction, pickAllAction, pickPageAction, previewAudienceAction, type AudiencePreview } from "./actions";

// 받는 사람 고르기(시안 NewsImport, NewsImportCond): 조건으로 고른 사람을 10명씩 표로 보여 주고 체크박스로 한 명씩 빼거나 더한다.
// 조건 추가 팝오버는 적용을 눌러야 바뀌고, 누르기 전에 "적용하면 N명"을 보여 준다. 조건 규칙과 조회는 고객 목록과 같다.
const f = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));
type GroupKey = "site" | "tag" | "contact" | "mail" | "seen" | "src" | "field";
const GROUPS: GroupKey[] = ["site", "tag", "contact", "mail", "seen", "src", "field"];
const BLANK: CondOptions = { matched: 0, groups: { site: [], tag: [], contact: [], mail: [], seen: [], src: [], field: [] } };
const ANDS: GroupKey[] = ["contact"];
const colors = ["#E0743A", "#3E7BD6", "#2E9C6A", "#9A5BD3", "#D24C79", "#C2410C", "#0E7581", "#5B6172"];
const hue = (id: string) => colors[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % colors.length];

const condCount = (c: AudCond, k: GroupKey) => (k === "seen" ? (c.seen ? 1 : 0) : k === "field" ? Object.keys(c.field ?? {}).length : (c[k] ?? []).length);

function Modal({ title, sub, onClose, children, foot }: { title: string; sub?: string; onClose: () => void; children: React.ReactNode; foot: React.ReactNode }) {
  useEffect(() => { const on = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", on); return () => window.removeEventListener("keydown", on); }, [onClose]);
  return (
    <>
      <div className="sd-scrim" onClick={onClose} />
      <div className="sd-modal sd-pick" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sd-mh"><div><h2>{title}</h2>{sub && <p className="sd-sub2">{sub}</p>}</div><button type="button" className="sd-ib" aria-label="x" onClick={onClose}><LkIcon name="x" /></button></div>
        <div className="sd-mb sd-pickbody">{children}</div>
        <div className="sd-mf sd-pickfoot">{foot}</div>
      </div>
    </>
  );
}

export default function AudiencePicker({ ws, T, audience, onClose, onApply }: { ws: string; T: Record<string, string>; audience: Audience; onClose: () => void; onApply: (a: Audience) => void }) {
  const [mode, setMode] = useState<"contacts" | "file" | "manual">(audience.mode ?? "contacts");
  const [cond, setCond] = useState<AudCond>(audience.mode === "contacts" || !audience.mode ? (audience.cond ?? {}) : {});
  // 받는 사람은 체크한 사람(pick)뿐이다. 옛 audience(조건에서 직접 뺌과 더함)는 열 때 체크한 사람으로 바꾼다
  const legacy = (audience.mode === "contacts" || !audience.mode) && !audience.pick && !!(Object.keys(audience.cond ?? {}).length || audience.out?.length || audience.add?.length);
  const [pick, setPick] = useState<string[]>(audience.pick ?? []);
  const [ready, setReady] = useState(!legacy);
  const [view, setView] = useState<"all" | "in" | "out">("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [data, setData] = useState<PickPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [opts, setOpts] = useState<CondOptions>(BLANK);
  const [names, setNames] = useState<Record<string, string>>({});
  const [pop, setPop] = useState(false);
  const [cur, setCur] = useState<GroupKey>("tag");
  const [draft, setDraft] = useState<AudCond>({});
  const [popQ, setPopQ] = useState("");
  const seq = useRef(0);
  const allRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!legacy) return;
    legacyPickAction(ws, { cond: audience.cond, out: audience.out, add: audience.add }).then((r) => { if (r.ok) setPick(r.ids); setReady(true); });
  }, [legacy, ws, audience]);

  // 표 한 쪽
  useEffect(() => {
    if (mode !== "contacts" || !ready) return;
    const my = ++seq.current;
    const h = setTimeout(async () => {
      const r = await pickPageAction(ws, { cond, pick, view, q, page });
      if (my !== seq.current) return;
      if (r.ok) { setData(r.data); setFailed(false); if (r.data.page !== page) setPage(r.data.page); } else setFailed(true);
    }, 180);
    return () => clearTimeout(h);
  }, [ws, mode, ready, cond, pick, view, q, page]);

  // 팝오버의 값과 값마다 사람 수(고른 draft 기준). 칩의 이름도 여기서 얻는다
  // 서버 액션은 부른 차례대로 처리되므로, 표가 처음 오기 전에 부르면 표가 이 조회 뒤로 밀린다
  const tabled = data !== null || failed;
  useEffect(() => {
    if (mode !== "contacts" || !tabled) return;
    let live = true;
    const h = setTimeout(async () => {
      const r = await condOptionsAction(ws, pop ? draft : cond);
      if (!live || !r.ok) return;
      setOpts(r.data);
      setNames((n) => ({ ...n, ...Object.fromEntries([...r.data.groups.site, ...r.data.groups.tag, ...r.data.groups.field].map((i) => [i.v, i.label ?? i.v])) }));
    }, pop ? 200 : 0);
    return () => { live = false; clearTimeout(h); };
  }, [ws, mode, tabled, pop, draft, cond]);

  const rows = data?.rows ?? [];
  // 머리 체크박스의 기준은 쪽이 아니라 필터 전체(조건, 탭, 검색어)다
  const pickable = data?.pickable ?? 0, picked = data?.picked ?? 0;
  useEffect(() => { if (allRef.current) allRef.current.indeterminate = picked > 0 && picked < pickable; }, [picked, pickable]);

  const toggle = (r: PickRow, on: boolean) => setPick((l) => (on ? (l.includes(r.id) ? l : [...l, r.id]) : l.filter((x) => x !== r.id)));
  const toggleAll = async (on: boolean) => {
    const r = await pickAllAction(ws, { cond, pick, view, q });
    if (!r.ok) { setFailed(true); return; }
    const ids = new Set(r.ids);
    setPick((l) => (on ? [...new Set([...l, ...r.ids])] : l.filter((x) => !ids.has(x))));
  };
  const reset = () => setPick([]);

  // 조건 칩과 팝오버
  const valName = (k: GroupKey, v: string) => (k === "site" || k === "tag" ? names[v] ?? "" : T[`o.${v}`] ?? v);
  const chipVals = (k: GroupKey) => (k === "field" ? Object.entries(cond.field ?? {}).map(([id, o]) => names[`${id}=${o}`] ?? o) : k === "seen" ? [valName(k, cond.seen ?? "")] : (cond[k] ?? []).map((v) => valName(k, v)));
  const keys = GROUPS.filter((k) => condCount(cond, k) > 0);
  const openPop = (k: GroupKey) => { setPop(true); setCur(k); setPopQ(""); setDraft(JSON.parse(JSON.stringify(cond))); };
  const removeCond = (k: GroupKey) => { setCond((c) => { const n = { ...c }; delete n[k]; return n; }); setPage(0); };
  const toggleOpt = (k: GroupKey, v: string, on: boolean) => setDraft((d) => {
    const n: AudCond = { ...d };
    if (k === "seen") n.seen = v;
    else if (k === "field") { const [id, ...rest] = v.split("="); const m = { ...(n.field ?? {}) }; if (on) m[id] = rest.join("="); else delete m[id]; if (Object.keys(m).length) n.field = m; else delete n.field; }
    else { const a = (n[k] ?? []) as string[]; const next = on ? [...a, v] : a.filter((x) => x !== v); if (next.length) (n as Record<string, unknown>)[k] = next; else delete n[k]; }
    return n;
  });
  const applyPop = () => { setCond(draft); setPage(0); setPop(false); };
  const items = opts.groups[cur];
  const qq = popQ.trim().toLowerCase();
  const label = (k: GroupKey, i: { v: string; label?: string }) => i.label ?? T[`o.${i.v}`] ?? i.v;
  const shown = items.filter((i) => !qq || label(cur, i).toLowerCase().includes(qq));
  const checked = (k: GroupKey, v: string) => (k === "seen" ? draft.seen === v : k === "field" ? (() => { const [id, ...rest] = v.split("="); return draft.field?.[id] === rest.join("="); })() : ((draft[k] ?? []) as string[]).includes(v));
  const hint = cur === "mail" ? T.popHintMail : cur === "field" && !items.length ? T.popHintField : cur === "site" && !items.length ? T.popHintSite : cur === "tag" && !items.length ? T.noTags : !shown.length && items.length ? f(T.popNoMatch, { q: popQ }) : "";

  const st = (r: PickRow) => T[`st.${r.status}`];

  // 파일 올리기, 직접 입력
  const [a, setA] = useState<Audience>(audience.mode === "file" || audience.mode === "manual" ? audience : { mode });
  const [text, setText] = useState((audience.mode === "manual" ? audience.emails ?? [] : []).map((e) => (e.name ? `${e.email}, ${e.name}` : e.email)).join("\n"));
  const [fileInfo, setFileInfo] = useState<string | null>(audience.mode === "file" ? f(T.fileCount, { n: audience.emails?.length ?? 0 }) : null);
  const [cnt, setCnt] = useState<AudiencePreview | null>(null);
  useEffect(() => {
    if (mode === "contacts") return;
    let on = true;
    const h = setTimeout(async () => { const r = await previewAudienceAction(ws, { ...a, mode }); if (on) setCnt(r); }, 250);
    return () => { on = false; clearTimeout(h); };
  }, [a, mode, ws]);
  const ok = cnt && cnt.ok ? cnt : null;

  const total = mode === "contacts" ? (ready ? data?.sum.total ?? 0 : 0) : ok?.total ?? 0;
  const apply = () => onApply(mode === "contacts" ? { mode, cond, pick } : { ...a, mode });
  const sum = data?.sum;

  return (
    <Modal title={T.pickTitle} sub={mode === "contacts" ? T.pickSub : undefined} onClose={onClose} foot={<>
      {mode === "contacts" && sum && (
        <div className="sd-sum" aria-live="polite">
          <span>{T["sum.cond"]} <b>{sum.cond}</b></span>
          <span className="eq">=</span><span className="tot">{f(T.people, { n: sum.total })}</span>
        </div>
      )}
      <button type="button" className="sd-btn ghost" onClick={onClose}>{T.cancel}</button>
      <button type="button" className="sd-btn" disabled={total === 0} onClick={apply}>{total ? f(T.decide, { n: total }) : T.decide0}</button></>}>
      <div className="sd-seg2 sd-tabs3" role="tablist">
        {(["contacts", "file", "manual"] as const).map((m) => <button key={m} type="button" role="tab" aria-selected={mode === m} aria-pressed={mode === m} onClick={() => { setMode(m); setPop(false); if (m !== "contacts") setA({ mode: m, emails: a.mode === m ? a.emails : [] }); }}>{T[`pick.${m}`]}</button>)}
      </div>

      {mode === "contacts" && (
        <>
          {pop && <div className="sd-catch" onClick={() => setPop(false)} />}
          <div className="sd-cond"><span className="lb">{T.cond}</span>
            {keys.map((k, i) => (
              <span key={k} className="sd-cwrap">
                {i > 0 && <span className="cand">{T.condAnd}</span>}
                <span className="sd-cchip"><span onDoubleClick={() => openPop(k)} title={T.condEditHint}>{T[`g.${k}`]}: <b>{chipVals(k).join(ANDS.includes(k) ? ", " : T.condOr)}</b></span>
                  <button type="button" aria-label={f(T.condRemove, { name: T[`g.${k}`] })} onClick={() => removeCond(k)}><LkIcon name="x" /></button></span>
              </span>
            ))}
            <button type="button" className="sd-btn xs ghost addc" aria-haspopup="dialog" aria-expanded={pop} onClick={() => (pop ? setPop(false) : openPop(keys[0] ?? "tag"))}><LkIcon name="plus" />{T.condAdd}</button>
            {keys.length > 0 && <button type="button" className="sd-clr" onClick={() => { setCond({}); setPage(0); }}>{T.condClear}</button>}
            {pop && (
              <PopPanel kind="split" className="sd-cpop" label={T.condAdd} onClose={() => setPop(false)} trigger={() => document.querySelector<HTMLElement>(".sd-btn.addc")}>
                <div className="cb">
                  <div className="gl" role="tablist" aria-label={T.condItems}>
                    {GROUPS.map((k) => (
                      <button key={k} type="button" role="tab" aria-selected={k === cur} onClick={() => { setCur(k); setPopQ(""); }}>
                        <span>{T[`g.${k}`]}{k === "mail" && <> <span className="tag">{T["g.sendTag"]}</span></>}</span>
                        {condCount(draft, k) > 0 && <small>{condCount(draft, k)}</small>}
                      </button>
                    ))}
                  </div>
                  <div className="ov">
                    <div className="os"><input type="search" placeholder={T.popSearch} aria-label={T.popSearchLabel} value={popQ} onChange={(e) => setPopQ(e.target.value)} /></div>
                    <div className="ol">
                      {shown.map((i) => (
                        <label key={i.v}><input type={cur === "seen" ? "radio" : "checkbox"} name="opt" checked={checked(cur, i.v)} onChange={(e) => toggleOpt(cur, i.v, e.target.checked)} />{label(cur, i)}<small>{i.n.toLocaleString()}</small></label>
                      ))}
                      {hint && <div className="hint">{hint}</div>}
                    </div>
                  </div>
                </div>
                <div className="cf"><span>{T.popRule}</span><b className="pre">{f(T.popPre, { n: opts.matched })}</b>
                  <button type="button" className="sd-btn xs ghost" onClick={() => setPop(false)}>{T.cancel}</button>
                  <button type="button" className="sd-btn xs" onClick={applyPop}>{T.popApply}</button></div>
              </PopPanel>
            )}
          </div>

          <div className="sd-tbar">
            <div className="sd-vt" role="group" aria-label={T.viewLabel}>
              {(["all", "in", "out"] as const).map((v) => <button key={v} type="button" aria-pressed={view === v} onClick={() => { setView(v); setPage(0); }}>{T[`view.${v}`]} <b>{data ? data.counts[v].toLocaleString() : "-"}</b></button>)}
            </div>
            <label className="sd-tsrch"><LkIcon name="search" /><input type="search" placeholder={T.tableSearch} aria-label={T.tableSearchLabel} value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} /></label>
          </div>

          <div className="sd-tw">
            {pick.length > 0 && (
              <div className="sd-selbar">{f(T["sel.picked"], { n: pick.length })} <button type="button" onClick={reset}>{T["sel.reset"]}</button></div>
            )}
            <table className="sd-pt">
              <thead><tr>
                <th className="c1"><input ref={allRef} type="checkbox" aria-label={T.allAria} checked={pickable > 0 && picked === pickable} disabled={!pickable || !ready} onChange={(e) => toggleAll(e.target.checked)} /></th>
                <th>{T.thCustomer}</th><th>{T.thTags}</th><th>{T.thSeen}</th><th>{T.thRecv}</th>
              </tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={r.on ? "" : "out"}>
                    <td className="c1"><input type="checkbox" checked={r.on} disabled={r.blocked} title={r.blocked ? (r.status === "noemail" ? T.noEmailTitle : T.blockedTitle) : ""} aria-label={f(T.rowAria, { name: r.name })} onChange={(e) => toggle(r, e.target.checked)} /></td>
                    <td><span className="nm"><i style={{ background: hue(r.id) }}>{[...r.name][0] ?? ""}</i><span><b>{r.name}</b><small>{r.email || T["st.noemail"]}</small></span></span></td>
                    <td>{r.tags.length ? r.tags.slice(0, 3).map((x) => <span key={x} className="tg">{x}</span>) : <span className="none">{T.noTag}</span>}</td>
                    <td>{r.seenDays === null ? "-" : r.seenDays === 0 ? T["seen.today"] : f(T["seen.days"], { n: r.seenDays })}</td>
                    <td><span className={`st2 ${r.status}`}>{st(r)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && <div className="sd-empty-r">{failed ? T.tableFail : !data ? "" : q.trim() ? T.emptySearch : view === "all" ? T.emptyAll : T.emptyView}</div>}
            <div className="sd-pgbar"><span>{data && data.shown ? f(T.range, { from: data.page * 10 + 1, to: Math.min(data.shown, data.page * 10 + 10), n: data.shown }) : ""}</span><span className="sp" />
              <button type="button" aria-label={T.prevPage} disabled={!data || data.page <= 0} onClick={() => setPage(page - 1)}><LkIcon name="left" /></button>
              {data && Array.from({ length: data.pages }, (_, i) => i).filter((i) => i < 1 || i >= data.pages - 1 || Math.abs(i - data.page) <= 1).map((i, k, arr) => (
                <span key={i} className="pgn">{k > 0 && i - arr[k - 1] > 1 && <span className="el">{"…"}</span>}<button type="button" aria-current={i === data.page ? "page" : undefined} onClick={() => setPage(i)}>{i + 1}</button></span>
              ))}
              <button type="button" aria-label={T.nextPage} disabled={!data || data.page >= data.pages - 1} onClick={() => setPage(page + 1)}><LkIcon name="right" /></button></div>
          </div>
        </>
      )}

      {mode === "file" && (
        <div className="sd-fld"><label className="sd-btn outline sd-up">{T.fileUpload}<input type="file" accept=".csv,.txt,text/csv,text/plain" hidden
          onChange={async (e) => { const file = e.target.files?.[0]; if (!file) return; const list = parseEmails(await file.text()); setA({ mode: "file", emails: list }); setFileInfo(f(T.fileCount, { n: list.length })); }} /></label>
          <small className="sd-muted">{fileInfo ?? T.fileHint}</small></div>
      )}
      {mode === "manual" && (
        <div className="sd-fld"><textarea className="sd-input sd-ta" rows={6} value={text} placeholder={T.manualHint}
          onChange={(e) => { setText(e.target.value); setA({ mode: "manual", emails: parseEmails(e.target.value) }); }} />
          <small className="sd-muted">{T.manualNote}</small></div>
      )}
      {mode !== "contacts" && (
        <dl className="sd-tally">
          <div><dt>{T.listed}</dt><dd>{ok ? ok.matched.toLocaleString() : "-"}</dd></div>
          <div><dt>{T.offLabel}<small>{T.offSub}</small></dt><dd>{ok ? `-${ok.off}` : "-"}</dd></div>
          <div><dt>{T.bounceLabel}</dt><dd>{ok ? `-${ok.bounced}` : "-"}</dd></div>
          <div className="sum"><dt>{T.recipients}</dt><dd>{ok ? ok.total.toLocaleString() : "-"}</dd></div>
        </dl>
      )}
    </Modal>
  );
}
