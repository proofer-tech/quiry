"use client";
import type { ReactNode } from "react";
import PopPanel from "@/components/PopPanel";
import LkIcon from "@/app/link/LkIcon";
import { filterOpts, type Gap, type Person, type VarOpt } from "@/lib/send-compose-vars";

// 치환자 메뉴(시안 NewsComposeVars)와 받는 사람별 미리보기 조각. 메일 작성과 문자 템플릿이 같이 쓴다.
// 치환자는 본문에 글자 {키} 나 {키|기본값} 으로 들어가고, 해석은 lib/send-vars.ts 한 곳이 맡는다.
const f = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));
export function VarMenu({ opts, q, idx, def, setDef, onPick, onClose, style, T, trigger }: {
  opts: VarOpt[]; q: string; idx: number; def: string; setDef: (s: string) => void; onPick: (o: VarOpt) => void; onClose: () => void;
  style: React.CSSProperties; T: Record<string, string>; trigger?: () => HTMLElement | null;
}) {
  const shown = filterOpts(opts, q);
  const cur = shown[Math.min(idx, shown.length - 1)];
  const groups: { g: VarOpt["g"]; h: string }[] = [{ g: "contact", h: T.vGContact }, { g: "field", h: T.vGField }, { g: "col", h: T.vGCol }];
  return (
    <PopPanel kind="menu" className="sd-slash sd-vmenu" role="listbox" label={T.vTitle} style={style} onClose={onClose} trigger={trigger}>
      {groups.map(({ g, h }) => {
        const rows = shown.filter((o) => o.g === g);
        return rows.length ? (
          <div key={g}>
            <div className="grp">{h}</div>
            {rows.map((o) => (
              <button type="button" key={o.key} role="option" aria-selected={o === cur} onMouseDown={(e) => { e.preventDefault(); onPick(o); }}>
                <span className="vl"><b>{o.label}</b>{o.sample && <small>{o.sample}</small>}</span>
                <span className={`cov${o.have < o.total ? " lo" : ""}`}>{o.total ? f(T.vHave, { n: o.have, total: o.total }) : ""}</span>
              </button>
            ))}
          </div>
        ) : null;
      })}
      {!shown.length && <div className="none">{T.vNone}</div>}
      {cur && (
        <div className="foot vdef">
          <label>{f(T.vDefault, { key: cur.label })}<input className="sd-input sm" value={def} maxLength={100} onChange={(e) => setDef(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onPick(cur); } }} /></label>
          <small>{T.vDefaultNote}</small>
        </div>
      )}
    </PopPanel>
  );
}
export function Stepper({ people, i, setI, T }: { people: Person[]; i: number; setI: (n: number) => void; T: Record<string, string> }) {
  const n = people.length, p = people[i];
  return (
    <span className="sd-stepper">
      <button type="button" aria-label={T.vPrev} disabled={i <= 0} onClick={() => setI(i - 1)}>‹</button>
      <span className="num">{p ? `${p.name || p.email} · ${i + 1} / ${n}` : "0 / 0"}</span>
      <button type="button" aria-label={T.vNext} disabled={i >= n - 1} onClick={() => setI(i + 1)}>›</button>
    </span>
  );
}

export function Banners({ warn, drop, T }: { warn: Gap[]; drop: Gap[]; T: Record<string, string> }): ReactNode {
  return (<>
    {warn.map((g) => <div key={g.id} className="sd-banner warn"><LkIcon name="alert" /><div><b>{f(T.vWarnT, { key: g.label, n: g.n })}</b>{f(T.vWarnB, { def: g.def })}</div></div>)}
    {drop.map((g) => <div key={g.id} className="sd-banner dg"><LkIcon name="alert" /><div><b>{f(T.vDgT, { key: g.label, n: g.n })}</b>{f(T.vDgB, { n: g.n })}</div></div>)}
  </>);
}
