"use client";
import { useMemo, useRef, useState } from "react";
import { fillVars } from "@/lib/send-vars";
import { filterOpts, gaps, toVars, tokenOf, varOpts, type Person, type VarOpt } from "@/lib/send-compose-vars";
import LkIcon from "@/app/link/LkIcon";
import { VarMenu, Banners, Stepper } from "./Vars";

// 문자 템플릿 작성(시안 NewsSmsTemplate): 내용에서 { 로 치환자를 넣고, 받는 사람이 보는 문자를 한 명씩 본다.
// 바이트와 LMS 인원은 bytes 가 있을 때만 보인다(문자 바이트 계산 함수는 티켓 419a382f 가 만든다).
// ponytail: 템플릿 선택과 저장은 템플릿 목록 화면(티켓 089e0c4c)이 이 컴포넌트를 불러 붙인다.
export type SmsBytes = (texts: string[]) => { max: number; longPeople: number };
export default function SmsTemplate({ T, value, onChange, people, fieldNames, bytes }: {
  T: Record<string, string>; value: string; onChange: (s: string) => void; people: Person[]; fieldNames: string[]; bytes?: SmsBytes;
}) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const [who, setWho] = useState(0);
  const [vm, setVm] = useState<{ typed: boolean; q: string; idx: number; at: number } | null>(null);
  const [def, setDef] = useState("");
  const opts = useMemo(() => varOpts(people, fieldNames, T), [people, fieldNames, T]);
  const shown = vm ? filterOpts(opts, vm.q) : [];
  const i = Math.min(who, people.length - 1), cur = people[i];
  const g = useMemo(() => gaps([value], people, T), [value, people, T]);
  const filled = (p: Person) => fillVars(value, toVars(p), T.nameFallback);
  const text = cur ? filled(cur).text : fillVars(value, { name: T.sampleName }, T.nameFallback).text;
  const sendable = people.filter((p) => !filled(p).missing.length);
  const b = bytes && sendable.length ? bytes(sendable.map((p) => filled(p).text)) : null;

  const detect = (s: string, caret: number) => {
    const m = s.slice(0, caret).match(/\{([^{}|\n]{0,40})$/);
    setVm(m && opts.length ? (o) => ({ typed: true, q: m[1], idx: o && o.q === m[1] ? o.idx : 0, at: caret }) : null);
  };
  const insert = (o: VarOpt) => {
    const el = ta.current!, caret = vm?.typed ? vm.at : el.selectionStart, from = vm?.typed ? value.lastIndexOf("{", caret - 1) : caret;
    const tok = tokenOf(o, def);
    onChange(value.slice(0, from) + tok + value.slice(caret)); setVm(null); setDef("");
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(from + tok.length, from + tok.length); });
  };
  return (
    <div className="sd-compose" aria-label={T.smsTitle}>
      <section className="sd-edit" style={{ position: "relative" }}>
        <div className="sd-vbar"><label htmlFor="sms-body">{T.smsBody}</label>
          <button type="button" className="sd-btn outline xs" aria-haspopup="dialog" aria-expanded={!!vm} onMouseDown={(e) => { e.preventDefault(); setVm(vm ? null : { typed: false, q: "", idx: 0, at: 0 }); }}>{T.vBtn}</button></div>
        <textarea id="sms-body" ref={ta} className="sd-input" style={{ minHeight: 160, height: "auto", padding: 12, lineHeight: 1.7 }} value={value}
          onChange={(e) => { onChange(e.target.value); detect(e.target.value, e.target.selectionStart); }}
          onKeyDown={(e) => {
            if (!vm?.typed || e.nativeEvent.isComposing) return;
            const n = Math.max(1, shown.length);
            if (e.key === "ArrowDown") { e.preventDefault(); setVm({ ...vm, idx: (vm.idx + 1) % n }); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setVm({ ...vm, idx: (vm.idx - 1 + n) % n }); }
            else if (e.key === "Enter") { e.preventDefault(); const o = shown[Math.min(vm.idx, shown.length - 1)]; if (o) insert(o); }
            else if (e.key === "Escape") { e.preventDefault(); setVm(null); }
          }} />
        <small className="sd-muted">{b ? <>{T.smsBytes.replace("{b}", String(b.max))} · {T.smsShort} {T.smsLong}</> : T.smsNoFn} {T.smsHint}</small>
        {b && b.longPeople === 0 && <div className="sd-banner info"><LkIcon name="info" /><div>{T.smsNoLong.replace("{n}", String(sendable.length))}</div></div>}
        {b && b.longPeople > 0 && <div className="sd-banner warn"><div><b>{b.longPeople}</b>{T.smsLong}</div></div>}
        <Banners warn={g.warn} drop={g.drop} T={T} />
        {vm && <VarMenu opts={opts} q={vm.q} idx={vm.idx} def={def} setDef={setDef} onPick={insert} onClose={() => { setVm(null); setDef(""); }} style={{ top: 48, left: 0 }} T={T} />}
      </section>
      <aside className="sd-prev" aria-label={T.smsWho} style={{ alignItems: "center" }}>
        <div className="sd-ph"><span>{T.smsWho}</span>{people.length > 0 && <Stepper people={people} i={i} setI={setWho} T={T} />}</div>
        <div className="sd-phone"><div>{text}</div></div>
      </aside>
    </div>
  );
}
