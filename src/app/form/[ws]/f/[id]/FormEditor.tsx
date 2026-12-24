"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { consoleApi } from "@/components/console/api";
import { t, type Locale } from "@/lib/i18n";
import FormShare, { type Access, type Install } from "./FormShare";
import type { AvatarStackItem } from "@/components/AvatarStack";

export type Kind = "name" | "email" | "phone" | "short_text" | "long_text" | "single_choice" | "multi_choice" | "consent";
export type ConsentCfg = { item_id: string; sites: string[]; channels: ("mail" | "sms")[]; night: boolean };
export type ConsentItemOpt = { id: string; name: string; template_key: string | null; published: boolean; version: string | null };
export type ConsentEnv = { on: boolean; items: ConsentItemOpt[]; sites: { id: string; name: string }[]; manageHref: string };
export type EditQuestion = { cid: string; key: string; kind: Kind; label: string; required: boolean; placeholder: string | null; help_text: string | null; hidden: boolean; options: string[]; max_length: number | null; display: "buttons" | "select"; max_choices: number | null; allow_other: boolean; consent: ConsentCfg | null };
const KINDS: Kind[] = ["name", "email", "phone", "short_text", "long_text", "single_choice", "multi_choice"];
const RES: Kind[] = ["name", "email", "phone"]; // 예약 키 = quiry 고객 연결(키가 종류와 같다)
const KEY_RE = /^[a-z][a-z0-9_]{0,39}$/;
const SUBS: Kind[] = ["email", "phone", "short_text", "long_text"];
const TEXT_MAX = { short_text: 500, long_text: 4000 } as const;
const isText = (k: Kind) => k === "short_text" || k === "long_text";
const isChoice = (k: Kind) => k === "single_choice" || k === "multi_choice";

// 선 1.75 아이콘 몇 개(콘솔 Icon 에 없는 것만 여기서 그린다)
const G: Record<string, React.ReactNode> = {
  grip: <><circle cx="9" cy="6" r="1.4" /><circle cx="15" cy="6" r="1.4" /><circle cx="9" cy="12" r="1.4" /><circle cx="15" cy="12" r="1.4" /><circle cx="9" cy="18" r="1.4" /><circle cx="15" cy="18" r="1.4" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
  copy: <><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" /></>,
  eyeOff: <><path d="M9.9 4.24A9.1 9.1 0 0 1 12 4c6.4 0 10 7 10 7a18 18 0 0 1-2.16 3.19M6.6 6.6A17.6 17.6 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6" /><path d="M14.1 14.1a3 3 0 0 1-4.2-4.2" /><path d="m2 2 20 20" /></>,
  eye: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  trash: <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />,
  plus: <path d="M12 5v14M5 12h14" />,
  chevron: <path d="m6 9 6 6 6-6" />,
  back: <path d="m15 18-6-6 6-6" />,
  share: <><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" /></>,
  x: <path d="M18 6 6 18M6 6l12 12" />,
  link: <><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></>,
  eyeSlash: <><path d="M9.9 4.24A9.1 9.1 0 0 1 12 4c6.4 0 10 7 10 7a18 18 0 0 1-2.16 3.19M6.6 6.6A17.6 17.6 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6" /><path d="m2 2 20 20" /></>,
  name: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  phone: <><rect x="7" y="2" width="10" height="20" rx="2" /><path d="M11 18h2" /></>,
  short_text: <path d="M4 9h16M4 15h10" />,
  long_text: <path d="M4 6h16M4 10h16M4 14h16M4 18h10" />,
  single_choice: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="3.5" fill="currentColor" /></>,
  consent: <><path d="M12 3 4 6v6c0 5 3.4 8 8 9 4.6-1 8-4 8-9V6z" /><path d="m8.5 12 2.5 2.5 4.5-5" /></>,
  multi_choice: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="m8 12 3 3 5-6" /></>,
};
const Ic = ({ n, fill }: { n: string; fill?: boolean }) => (
  <svg viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke={fill ? "none" : "currentColor"} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{G[n]}</svg>
);

let seq = 0;
const cid = () => `c${++seq}`;

function Cnt({ id, lbl, n, max }: { id: string; lbl: string; n: number; max: number }) {
  return <span id={id} className={`qs-cnt qe-cnt qe-num${n >= max ? " full" : n >= max * 0.9 ? " near" : ""}`}><span className="qe-sr">{lbl} </span>{n}/{max}</span>;
}

export default function FormEditor({ ws, locale, formId, title: title0, description: desc0, statusOpen, access: access0, wsName, members, manage, install, initial, isDefault, responses, consent: cenv, partner }: {
  ws: string; locale: Locale; formId: string; title: string; description: string; statusOpen: boolean; access: Access; wsName: string; members: { items: AvatarStackItem[]; count: number }; manage: boolean; install: Install; partner?: boolean; initial: Omit<EditQuestion, "cid">[]; isDefault?: boolean; responses?: number | null; consent?: ConsentEnv;
}) {
  const [access, setAccess] = useState<Access>(access0);
  const [sharing, setSharing] = useState(false);
  const isOpen = statusOpen && access !== "private";
  const T = (k: string, v?: Record<string, string | number>) => t(locale, k, v);
  const [qs, setQs] = useState<EditQuestion[]>(() => initial.map((q) => ({ ...q, cid: cid(), options: Array.isArray(q.options) ? q.options.map(String) : [], display: q.display === "select" ? "select" : "buttons", max_length: q.max_length ?? null, max_choices: q.max_choices ?? null, allow_other: q.allow_other === true, consent: q.consent ?? null })));
  const [title, setTitle] = useState(title0);
  const [desc, setDesc] = useState(desc0);
  const [headOpen, setHeadOpen] = useState(false);
  const [said, setSaid] = useState(""); // 90%에 처음 닿을 때 한 번만 알리는 남은 글자 수
  const typing = (v: string, before: number, max: number, set: (v: string) => void) => {
    set(v); setDirty(true); setState("idle");
    const at = Math.ceil(max * 0.9);
    if (before < at && v.length >= at && v.length < max) setSaid(T("form.edit.remain", { n: max - v.length }));
  };
  const [open, setOpen] = useState<string | null>(null);
  const [tyOpen, setTyOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addPane, setAddPane] = useState(false); // 오른쪽에 약관과 동의 항목을 펼친 상태
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [dirty, setDirty] = useState(false);
  const [err, setErr] = useState("");
  const drag = useRef<string | null>(null);

  const edit = (next: EditQuestion[]) => { setQs(next); setDirty(true); setState("idle"); setErr(""); };
  const patch = (id: string, p: Partial<EditQuestion>) => edit(qs.map((q) => (q.cid === id ? { ...q, ...p } : q)));
  const keyCount = (k: string) => qs.filter((q) => q.key === k).length;
  const [unlinked, setUnlinked] = useState<string[]>([]); // 연결 안 함으로 바꾼 질문(cid). 이 질문은 예약 키를 쓸 수 없다
  const [lkOpen, setLkOpen] = useState(false);
  const isRes = (k: string) => RES.includes(k as Kind);
  const linked = (q: EditQuestion) => !q.hidden && isRes(q.kind) && q.key === q.kind && !unlinked.includes(q.cid);
  const usedBy = (q: EditQuestion) => qs.some((x) => x !== q && x.key === q.kind); // 다른 질문이 이 질문 종류의 예약 키를 쓰는 중
  const keyProblem = (q: EditQuestion) => (!KEY_RE.test(q.key) ? T("form.edit.keyInvalid") : keyCount(q.key) > 1 ? T("form.edit.keyDup") : isRes(q.key) && !linked(q) && !(q.hidden && q.key === q.kind) ? T("form.edit.keyReserved") : "");
  const firstBad = qs.find((q) => keyProblem(q));
  const nextKey = () => { let i = qs.length + 1; while (qs.some((q) => q.key === `q${i}`)) i++; return `q${i}`; };

  // 질문 추가 메뉴(시안 FormAddConsent): 종류를 고르면 그 종류의 새 질문이 붙고, 약관과 동의는 항목까지 골라 붙는다
  const add = (kind: Kind | "hidden" = "short_text", item?: ConsentItemOpt) => {
    const res = isRes(kind) && !qs.some((x) => x.key === kind);
    const q: EditQuestion = { cid: cid(), key: res ? kind : nextKey(), kind: kind === "hidden" ? "short_text" : kind, label: item?.name ?? "", required: kind === "email" && res, placeholder: "", help_text: "", hidden: kind === "hidden", options: isChoice(kind as Kind) ? [""] : [], max_length: null, display: "buttons", max_choices: null, allow_other: false, consent: item ? { item_id: item.id, sites: [], channels: ["mail"], night: false } : null };
    edit([...qs, q]); setOpen(q.cid); setAddOpen(false); setAddPane(false);
  };
  const dup = (q: EditQuestion) => { const c = { ...q, cid: cid(), key: nextKey(), options: [...q.options], consent: q.consent ? { ...q.consent } : null }; const i = qs.indexOf(q); edit([...qs.slice(0, i + 1), c, ...qs.slice(i + 1)]); setOpen(c.cid); };
  // 종류를 바꿔도 질문 글과 키는 그대로. 새 종류에 없는 설정은 저장할 때 서버가 버린다
  // 종류를 바꾸면 연결이 풀리고 키는 그대로 둔다(예약 키면 email_1 처럼 바꾼다). 새 질문(키 q숫자)이 이름, 이메일, 전화 종류가 되고 그 연결이 비어 있으면 자동으로 연결한다
  const freeKey = (base: string, self: EditQuestion) => { let k = `${base}_1`, i = 1; while (qs.some((x) => x !== self && x.key === k)) k = `${base}_${++i}`; return k; };
  const changeKind = (q: EditQuestion, kind: Kind) => {
    const key = isRes(q.key) && q.key !== kind ? freeKey(q.key, q) : q.key;
    const auto = isRes(kind) && /^q\d+$/.test(key) && !qs.some((x) => x !== q && x.key === kind);
    setUnlinked(unlinked.filter((c) => c !== q.cid));
    if (kind === "consent") { // 확정 문구가 있는 첫 항목으로 시작한다. 늘 선택이다
      const it = cenv?.items.find((x) => x.published);
      if (!it) return;
      patch(q.cid, { kind, key, required: false, hidden: false, consent: { item_id: it.id, sites: [], channels: ["mail"], night: false }, ...(q.label ? {} : { label: it.name }) });
      return;
    }
    patch(q.cid, { kind, consent: null, key: auto ? kind : key, options: isChoice(kind) && !q.options.length ? [""] : q.options, ...(kind === "email" && auto ? { required: true } : {}) });
  };
  // 연결: 키를 예약 키로 정한다. 연결 안 함: 키를 직접 쓰게 하고 예약 키였으면 email_1 처럼 바꾼다
  const link = (q: EditQuestion, on: boolean) => {
    setLkOpen(false);
    if (on) { setUnlinked(unlinked.filter((c) => c !== q.cid)); patch(q.cid, { key: q.kind, ...(q.kind === "email" ? { required: true } : {}) }); }
    else { setUnlinked([...unlinked, q.cid]); patch(q.cid, { key: freeKey(q.kind, q) }); }
  };
  const remove = (q: EditQuestion) => { edit(qs.filter((x) => x !== q)); setOpen(null); };
  const move = (from: string, to: string) => {
    if (from === to) return;
    const a = qs.findIndex((q) => q.cid === from), b = qs.findIndex((q) => q.cid === to);
    if (a < 0 || b < 0) return;
    const n = [...qs]; const [m] = n.splice(a, 1); n.splice(b, 0, m); edit(n);
  };
  const shift = (q: EditQuestion, d: number) => { const i = qs.indexOf(q) + d; if (i >= 0 && i < qs.length) move(q.cid, qs[i].cid); };

  const save = async () => {
    if (!manage || state === "saving") return;
    if (firstBad) { setOpen(firstBad.cid); setErr(T("form.edit.blocked", { reason: keyProblem(firstBad) })); setState("error"); return; }
    setState("saving"); setErr("");
    try {
      await consoleApi(ws, "form-save", { form_id: formId, title, description: desc, questions: qs.map(({ cid: _c, ...q }) => q) });
      setState("saved"); setDirty(false);
    } catch (e) {
      const m = (e as Error).message;
      setErr(m === "duplicate_key" ? T("form.edit.blocked", { reason: T("form.edit.keyDup") }) : T("form.edit.saveFailed")); setState("error");
    }
  };

  const base = `/console/${ws}/f/${formId}`;
  const shown = qs.filter((q) => !q.hidden).length;
  const status = state === "saving" ? "…" : state === "saved" ? T("form.edit.saved") : state === "error" ? err : dirty ? T("form.edit.dirty") : "";
  const cItem = (q: EditQuestion) => cenv?.items.find((x) => x.id === q.consent?.item_id);
  const isMkt = (q: EditQuestion) => cItem(q)?.template_key === "marketing_email";
  const setC = (q: EditQuestion, p: Partial<ConsentCfg>) => patch(q.cid, { consent: { ...q.consent!, ...p } });
  const pickItem = (q: EditQuestion, id: string) => { const it = cenv?.items.find((x) => x.id === id); if (!it?.published) return; patch(q.cid, { consent: { item_id: id, sites: [], channels: ["mail"], night: false }, label: q.label && q.label !== cItem(q)?.name ? q.label : it.name }); };
  const lbl = (q: EditQuestion) => q.label || T(`form.kind.${q.kind}`);

  return (
    <div className="qe">
      <header className="qe-top">
        <div className="qe-crumb">
          <Link href={`/console/${ws}`}><Ic n="back" />{T("form.edit.crumbBack")}</Link><span aria-hidden="true" className="qe-sub">/</span>
          <label><span className="qe-sr">{T("form.edit.nameLabel")}</span><input value={title} maxLength={60} disabled={!manage} onChange={(e) => { setTitle(e.target.value); setDirty(true); setState("idle"); }} /></label>
          <span className={`qe-chip ${isOpen ? "ok" : ""}`}>{isOpen ? T("form.edit.open") : T("form.edit.notOpen")}</span>
        </div>
        <div className="qe-end">
          <span className="qe-saved" role="status" aria-live="polite" data-state={state}>{status}</span>
          {!isDefault && <button type="button" className="qe-btn outline" aria-haspopup="dialog" onClick={() => setSharing(true)}><Ic n="share" />{T("form.edit.share")}</button>}
          <button type="button" className="qe-btn" disabled={!manage || state === "saving" || !dirty} onClick={save}>{T("form.edit.save")}</button>
        </div>
      </header>
      <nav className="qe-tabs" role="tablist" aria-label={T("form.edit.tabs")}>
        <Link className="qe-tab" role="tab" href={base} aria-selected="true">{T("form.edit.tabQuestions")}</Link>
        <Link className="qe-tab" role="tab" href={`${base}/settings`} aria-selected="false">{T("form.edit.tabSettings")}</Link>
        {!isDefault && <Link className="qe-tab" role="tab" href={`${base}/responses`} aria-selected="false">{T("form.edit.tabResponses")}{responses != null && <span className="qr-n qe-num">{responses}</span>}</Link>}
      </nav>
      <div className="qe-body">
        <div className="qe-col">
          <div className="qe-hint"><span>{manage ? T("form.edit.hint") : T("form.edit.readOnly")}</span><span className="qe-num">{T("form.edit.count", { n: shown })}</span></div>
          {headOpen && manage ? (
            <section className="qe-head on" role="group" aria-label={T("form.edit.headEditing")}>
              <label className="qe-fw"><span className="qe-sr">{T("form.edit.titleLabel")}</span><input className="qe-tt" autoFocus value={title} maxLength={60} aria-describedby="qe-cnt-t" onChange={(e) => { typing(e.target.value, title.length, 60, setTitle); }} /><Cnt id="qe-cnt-t" lbl={T("form.edit.titleCount")} n={title.length} max={60} /></label>
              {title.length >= 60 && <p className="qe-lim" role="status">{T("form.edit.titleMax")}</p>}
              <label className="qe-fw"><span className="qe-sr">{T("form.edit.descLabel")}</span><textarea className="qe-dsc" rows={2} value={desc} maxLength={300} placeholder={T("form.edit.descPh")} aria-describedby="qe-cnt-d" onChange={(e) => { typing(e.target.value, desc.length, 300, setDesc); }} /><Cnt id="qe-cnt-d" lbl={T("form.edit.descCount")} n={desc.length} max={300} /></label>
              {desc.length >= 300 && <p className="qe-lim" role="status">{T("form.edit.descMax")}</p>}
              <p className="qe-hcap"><span>{T("form.edit.headCap")}</span></p>
              <span className="qe-sr" role="status" aria-live="polite">{said}</span>
              <button type="button" className="qe-btn outline" onClick={() => setHeadOpen(false)}>{T("form.edit.headDone")}</button>
            </section>
          ) : (
            <section className={`qe-head${manage ? " hov" : ""}`} {...(manage ? { role: "button", tabIndex: 0, "aria-label": T("form.edit.headEdit"), onClick: () => { setOpen(null); setHeadOpen(true); }, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(null); setHeadOpen(true); } } } : {})}>
              <h2>{title}</h2>{desc && <p>{desc}</p>}
            </section>
          )}
          {qs.map((q) => {
            const on = open === q.cid;
            const problem = keyProblem(q);
            const grip = <span className="qe-grip" aria-hidden="true" title={T("form.edit.grip")}><Ic n="grip" fill /></span>;
            if (!on) {
              const press = () => { setHeadOpen(false); setOpen(q.cid); };
              const dnd = manage ? {
                draggable: true,
                onDragStart: (e: React.DragEvent) => { drag.current = q.cid; e.dataTransfer.effectAllowed = "move"; },
                onDragOver: (e: React.DragEvent) => { if (drag.current) e.preventDefault(); },
                onDrop: (e: React.DragEvent) => { e.preventDefault(); if (drag.current) move(drag.current, q.cid); drag.current = null; },
              } : {};
              const kd = (e: React.KeyboardEvent) => {
                if (e.altKey && manage && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); shift(q, e.key === "ArrowUp" ? -1 : 1); }
                else if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); press(); }
              };
              if (q.hidden) return (
                <div key={q.cid} className="qe-hidq" role="button" tabIndex={0} title={T("form.edit.hiddenTitle")} aria-label={T("form.edit.editQuestion", { label: lbl(q) })} onClick={press} onKeyDown={kd} {...dnd}>
                  <Ic n="eyeOff" />{T("form.edit.hiddenQuestion", { label: lbl(q) })}<span className="qe-mono">{q.key}</span>
                </div>
              );
              return (
                <div key={q.cid} className="qe-q" role="button" tabIndex={0} aria-label={T("form.edit.editQuestion", { label: lbl(q) })} onClick={press} onKeyDown={kd} {...dnd}>
                  {grip}
                  <span className="qe-lb">{lbl(q)}{q.required && <span className="qe-req" aria-hidden="true">*</span>}{linked(q) && <span className="qe-rk" title={T(`form.edit.chipTitle.${q.kind}`)}><Ic n="link" />{T(`form.edit.chip.${q.kind}`)}</span>}</span>
                  {q.kind === "consent" ? <div className="qe-opts"><span className="qe-opt"><i />{T("form.page.consentOpt")} {cItem(q)?.name ?? ""}</span></div>
                    : q.kind === "long_text" ? <textarea className="qe-in" placeholder={q.placeholder ?? ""} tabIndex={-1} readOnly />
                    : isChoice(q.kind) ? <div className="qe-opts">{q.options.map((o) => <span key={o} className="qe-opt"><i />{o}</span>)}</div>
                    : <input className="qe-in" placeholder={q.placeholder ?? ""} tabIndex={-1} readOnly />}
                  {q.help_text && <span className="qe-help">{q.help_text}</span>}
                </div>
              );
            }
            return (
              <div key={q.cid} className="qe-q on" role="group" aria-label={T("form.edit.editing", { label: lbl(q) })}>
                {grip}
                <fieldset className="qe-fs" disabled={!manage}>
                  <div className="qe-row">
                    <label className="qe-grow"><span className="qe-sr">{T("form.edit.questionLabel")}</span>
                      <input className="qe-qt" autoFocus value={q.label} maxLength={200} placeholder={T(`form.kind.${q.kind}`)} onChange={(e) => patch(q.cid, { label: e.target.value })} /></label>
                    <div className="qe-ty" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setTyOpen(false); }} onKeyDown={(e) => { if (e.key === "Escape") setTyOpen(false); }}>
                      <button type="button" className="qe-tyb" aria-haspopup="listbox" aria-expanded={tyOpen} aria-label={T("form.edit.type")} onClick={() => setTyOpen(!tyOpen)}><span className="qe-lead"><Ic n={q.kind === "email" ? "mail" : q.kind} /></span>{T(`form.kind.${q.kind}`)}<Ic n="chevron" /></button>
                      {tyOpen && (
                        <div className="qe-tymenu" role="listbox" aria-label={T("form.edit.type")}>
                          {KINDS.map((k) => (
                            <div key={k}>
                              {k === "short_text" && <div className="qe-tysep" role="separator" />}
                              <button type="button" role="option" aria-selected={k === q.kind} className="qe-tyi" onClick={() => { setTyOpen(false); changeKind(q, k); }}><span className="qe-tyl"><span className="qe-lead"><Ic n={k === "email" ? "mail" : k} /></span>{T(`form.kind.${k}`)}</span>{SUBS.includes(k) && <small>{T(`form.edit.typeSub.${k}`)}</small>}</button>
                            </div>
                          ))}
                          {cenv?.on && <div><div className="qe-tysep" role="separator" />
                            <button type="button" role="option" aria-selected={q.kind === "consent"} className="qe-tyi" disabled={!cenv.items.some((x) => x.published)} onClick={() => { setTyOpen(false); changeKind(q, "consent"); }}><span className="qe-tyl"><span className="qe-lead"><Ic n="consent" /></span>{T("form.kind.consent")}</span><small>{T("form.edit.typeSub.consent")}</small></button></div>}
                          <p className="qe-tyfoot">{T("form.edit.typeFoot")}</p>
                        </div>
                      )}</div>
                  </div>
                  {q.kind === "consent" && q.consent ? (
                    <div className="qe-optedit qe-consent" role="group" aria-label={T("form.kind.consent")}>
                      <div className="qe-crow"><span className="lbl">{T("form.edit.consentItem")}</span>
                        <span className="ctl"><select value={q.consent.item_id} onChange={(e) => pickItem(q, e.target.value)}>
                          {(cenv?.items ?? []).map((it) => <option key={it.id} value={it.id} disabled={!it.published}>{it.name}{it.published ? ` · ${it.version}` : ` (${T("form.edit.consentNoText")})`}</option>)}
                        </select><a href={cenv?.manageHref}>{T("form.edit.consentManage")}</a></span></div>
                      {isMkt(q) && <>
                        <div className="qe-crow top"><span className="lbl">{T("form.edit.consentSites")}</span>
                          <span className="stack">{(cenv?.sites ?? []).map((st) => <label key={st.id} className="qe-check"><input type="checkbox" checked={q.consent!.sites.includes(st.id)} onChange={(e) => setC(q, { sites: e.target.checked ? [...q.consent!.sites, st.id] : q.consent!.sites.filter((x) => x !== st.id) })} /> {st.name}</label>)}</span></div>
                        <div className="qe-crow top"><span className="lbl">{T("form.edit.consentChannels")}</span>
                          <span className="stack">{(["mail", "sms"] as const).map((c) => <label key={c} className="qe-check"><input type="checkbox" checked={q.consent!.channels.includes(c)} onChange={(e) => setC(q, { channels: e.target.checked ? [...q.consent!.channels, c] : q.consent!.channels.filter((x) => x !== c) })} /> {T(c === "mail" ? "form.edit.consentMail" : "form.edit.consentSms")}</label>)}</span></div>
                        <div className="qe-crow top"><span className="lbl">{T("form.edit.consentNightLabel")}</span>
                          <span className="stack"><label className="qe-check"><input type="checkbox" checked={q.consent.night} onChange={(e) => setC(q, { night: e.target.checked })} /> {T("form.edit.consentNight")}</label>
                            <span className="qe-muted">{T("form.edit.consentNightHint")}</span></span></div>
                      </>}
                      <p className="qe-cnote">{T("form.edit.consentNote")}</p>
                      {isMkt(q) && <p className="qe-muted">{T("form.edit.consentMktNote")}</p>}
                      {cItem(q)?.version && <div className="qe-crow"><span className="lbl">{T("form.edit.consentText")}</span>
                        <span className="ctl"><span className="qe-muted">{T(cItem(q)!.template_key ? "form.edit.consentKindTpl" : "form.edit.consentKindCustom")} · {cItem(q)!.version}</span><a href={`${cenv?.manageHref}/${q.consent.item_id}`} target="_blank" rel="noreferrer">{T("form.edit.consentFix")}</a></span></div>}
                    </div>
                  ) : isChoice(q.kind) ? (
                    <div className="qe-optedit" role="group" aria-label={T("form.edit.optionsLabel")}>
                      {q.options.map((o, i) => (
                        <div key={i} className="qe-optrow"><i className={q.kind === "multi_choice" ? "qe-radio sq" : "qe-radio"} aria-hidden="true" />
                          <input className="qe-optin" value={o} maxLength={200} aria-label={T("form.edit.optionN", { n: i + 1 })} onChange={(e) => patch(q.cid, { options: q.options.map((x, j) => (j === i ? e.target.value : x)) })} />
                          <button type="button" className="qe-ib ox" aria-label={T("form.edit.removeOption")} onClick={() => patch(q.cid, { options: q.options.filter((_, j) => j !== i) })}><Ic n="x" /></button>
                        </div>
                      ))}
                      {q.allow_other && (
                        <div className="qe-optrow"><i className={q.kind === "multi_choice" ? "qe-radio sq" : "qe-radio"} aria-hidden="true" />
                          <span className="qe-optin etc">{T("form.edit.optOther")} <small>{T("form.edit.optOtherHint")}</small></span>
                          <button type="button" className="qe-ib ox" aria-label={T("form.edit.removeOther")} onClick={() => patch(q.cid, { allow_other: false })}><Ic n="x" /></button>
                        </div>
                      )}
                      <div className="qe-oadd">
                        <button type="button" className="qe-add sm" onClick={() => patch(q.cid, { options: [...q.options, ""] })}><Ic n="plus" />{T("form.edit.addOption")}</button>
                        {!q.allow_other && <><span className="qe-muted">{T("form.edit.or")}</span><button type="button" className="qe-add sm" onClick={() => patch(q.cid, { allow_other: true })}>{T("form.edit.addOther")}</button></>}
                      </div>
                    </div>
                  ) : q.hidden ? (
                    <div className="qe-hidbox"><Ic n="eyeSlash" /><span>{T("form.edit.hidNote")}<code className="qe-mono">{`Quiry.form.open("${formId.slice(0, 6)}", { values: { ${q.key || "key"}: "..." } })`}</code></span></div>
                  ) : (
                    <label className="qe-phl"><span className="qe-sr">{T("form.edit.placeholder")}</span>
                      <input className="qe-in qe-ph" value={q.placeholder ?? ""} maxLength={200} onChange={(e) => patch(q.cid, { placeholder: e.target.value })} />
                      <span className="qe-phcap">{T("form.edit.placeholderCap")}</span></label>
                  )}
                  <label><span className="qe-sr">{T("form.edit.helpText")}</span>
                    <input className="qe-helpin" value={q.help_text ?? ""} maxLength={300} placeholder={T("form.edit.helpText")} onChange={(e) => patch(q.cid, { help_text: e.target.value })} /></label>
                  <label className="qe-keyrow">{T("form.edit.key")}
                    <input value={q.key} maxLength={40} spellCheck={false} readOnly={linked(q)} aria-invalid={!!problem} aria-describedby={`${q.cid}-k`} onChange={(e) => patch(q.cid, { key: e.target.value })} />
                    <span id={`${q.cid}-k`} className={problem ? "qe-keyerr" : ""} role={problem ? "alert" : undefined}>{problem || (linked(q) ? T("form.edit.keyLinked", { key: q.key }) : T("form.edit.keyHelp"))}</span></label>
                  {q.kind === "phone" && !q.hidden && <p className="qe-tnote">{T("form.edit.phoneNote")}</p>}
                  {isText(q.kind) && !q.hidden && (
                    <label className="qe-limrow">{T("form.edit.maxLength")}
                      <input type="number" inputMode="numeric" min={1} max={TEXT_MAX[q.kind as "short_text" | "long_text"]} value={q.max_length ?? ""} placeholder={String(TEXT_MAX[q.kind as "short_text" | "long_text"])}
                        onChange={(e) => patch(q.cid, { max_length: e.target.value === "" ? null : Math.max(1, Math.min(TEXT_MAX[q.kind as "short_text" | "long_text"], Math.trunc(Number(e.target.value)) || 1)) })} /></label>
                  )}
                  {isChoice(q.kind) && !q.hidden && (
                    <label className="qe-limrow">{q.kind === "multi_choice" ? T("form.edit.maxChoices") : T("form.edit.display")}
                      {q.kind === "multi_choice" ? (
                        <select value={q.max_choices ?? ""} onChange={(e) => patch(q.cid, { max_choices: e.target.value === "" ? null : Number(e.target.value) })}>
                          <option value="">{T("form.edit.maxNone")}</option>
                          {Array.from(new Set([...Array.from({ length: Math.max(q.options.length + (q.allow_other ? 1 : 0), 2) - 1 }, (_, i) => i + 2), ...(q.max_choices ? [q.max_choices] : [])])).sort((x, y) => x - y).map((n) => <option key={n} value={n}>{T("form.edit.maxN", { n })}</option>)}
                        </select>
                      ) : (
                        <><select value={q.display} onChange={(e) => patch(q.cid, { display: e.target.value as "buttons" | "select" })}>
                          <option value="buttons">{T("form.edit.displayButtons")}</option><option value="select">{T("form.edit.displaySelect")}</option>
                        </select><span className="qe-muted">{T("form.edit.displayHint")}</span></>
                      )}</label>
                  )}
                  <div className="qe-bar">
                    {isRes(q.kind) && !q.hidden && (
                      <div className="qe-ty" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setLkOpen(false); }} onKeyDown={(e) => { if (e.key === "Escape") setLkOpen(false); }}>
                        <button type="button" className="qe-pill" aria-haspopup="listbox" aria-expanded={lkOpen} data-on={linked(q)} onClick={() => setLkOpen(!lkOpen)}><Ic n="mail" />{linked(q) ? T(`form.edit.link.${q.kind}`) : T("form.edit.linkNone")}<Ic n="chevron" /></button>
                        {lkOpen && (
                          <div className="qe-tymenu" role="listbox" aria-label={T("form.edit.linkTitle")}>
                            <button type="button" role="option" aria-selected={linked(q)} aria-disabled={!linked(q) && usedBy(q) || undefined} className="qe-tyi" style={!linked(q) && usedBy(q) ? { opacity: 0.5 } : undefined} onClick={() => { if (linked(q) || !usedBy(q)) link(q, true); }}>
                              <span className="qe-tyl">{T(`form.edit.link.${q.kind}`)}</span><small>{!linked(q) && usedBy(q) ? T("form.edit.linkUsed") : q.kind}</small></button>
                            <button type="button" role="option" aria-selected={!linked(q)} className="qe-tyi" onClick={() => link(q, false)}><span className="qe-tyl">{T("form.edit.linkNone")}</span></button>
                          </div>
                        )}</div>
                    )}
                    <span className="qe-spacer" />
                    <button type="button" className="qe-ib" aria-label={T("form.edit.dup")} title={T("form.edit.dup")} onClick={() => dup(q)}><Ic n="copy" /></button>
                    <button type="button" className="qe-ib" aria-label={q.hidden ? T("form.edit.show") : T("form.edit.hide")} title={q.hidden ? T("form.edit.show") : T("form.edit.hide")} onClick={() => patch(q.cid, q.hidden ? { hidden: false } : { hidden: true, required: false })}><Ic n={q.hidden ? "eye" : "eyeOff"} /></button>
                    <button type="button" className="qe-ib" aria-label={T("form.edit.remove")} title={T("form.edit.remove")} onClick={() => remove(q)}><Ic n="trash" /></button>
                    <span className="qe-vbar" aria-hidden="true" />
                    <label className="qe-reqt" data-locked={(linked(q) && q.kind === "email") || q.hidden || q.kind === "consent" || undefined}>{T("form.edit.required")}
                      <input type="checkbox" role="switch" className="qe-sw" checked={q.kind !== "consent" && (q.required || (linked(q) && q.kind === "email"))} disabled={(linked(q) && q.kind === "email") || q.hidden || q.kind === "consent"} title={q.kind === "consent" ? T("form.edit.consentRequired") : q.hidden ? T("form.edit.requiredHidden") : undefined} onChange={(e) => patch(q.cid, { required: e.target.checked })} />
                      {linked(q) && q.kind === "email" && <span className="qe-tip" role="tooltip">{T("form.edit.requiredLocked")}</span>}</label>
                  </div>
                </fieldset>
              </div>
            );
          })}
          {manage && <div className="qe-addw" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) { setAddOpen(false); setAddPane(false); } }} onKeyDown={(e) => { if (e.key === "Escape") { setAddOpen(false); setAddPane(false); } }}>
            {addOpen && (
              <div className="qe-qmenu" role="dialog" aria-label={T("form.edit.add")}>
                <div className="qg" role="listbox" aria-label={T("form.edit.type")}>
                  <span className="qh">{T("form.edit.addGroup")}</span>
                  {KINDS.map((k) => <button key={k} type="button" className="qo" role="option" aria-selected="false" onClick={() => add(k)}>{T(`form.kind.${k}`)}</button>)}
                  <button type="button" className="qo" role="option" aria-selected="false" onClick={() => add("hidden")}>{T("form.edit.addHidden")}</button>
                  {cenv?.on && <><span className="qh">{T("form.kind.consent")}</span>
                    <button type="button" className="qo" role="option" aria-selected={addPane} onClick={() => setAddPane(!addPane)}>{T("form.kind.consent")} <span aria-hidden="true">›</span></button></>}
                </div>
                {addPane && cenv?.on && (
                  <div><div className="qr" role="listbox" aria-label={T("form.edit.addConsentList")}>
                    <span className="qh">{T("form.edit.addConsentHead")}</span>
                    {cenv.items.map((it) => (
                      <button key={it.id} type="button" className="ci" role="option" aria-disabled={!it.published || undefined} onClick={() => it.published && add("consent", it)}>
                        <b>{it.name} <span className={`bd ${it.template_key ? (it.published ? "t" : "t") : ""}`}>{T(it.template_key ? "form.edit.consentKindTpl" : "form.edit.consentKindCustom")}{it.published ? ` · ${it.version}` : ""}</span></b>
                        {!it.published ? <small>{T("form.edit.addNoText")}</small> : it.template_key === "marketing_email" ? <small>{T("form.edit.addMktSub")}</small> : null}
                      </button>
                    ))}
                  </div>
                  <div className="mf"><span>{T("form.edit.typeSub.consent")}</span><a href={cenv.manageHref}>{T("form.edit.consentManage")}</a></div></div>
                )}
              </div>
            )}
            <button type="button" className="qe-add" aria-expanded={addOpen} onClick={() => { setAddOpen(!addOpen); setAddPane(false); }}><Ic n="plus" />{T("form.edit.add")}</button>
          </div>}
        </div>
      </div>
      {sharing && <FormShare ws={ws} wsName={wsName} locale={locale} formId={formId} title={title} manage={manage} initial={access} members={members} install={install} partner={partner} onClose={() => setSharing(false)} onSaved={setAccess} />}
    </div>
  );
}
