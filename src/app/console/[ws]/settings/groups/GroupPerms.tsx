"use client";
import { useState } from "react";
import SiteIcon from "@/components/console/SiteIcon";

export type PermItem = { key: string; label: string; hint?: string };
export type Section = { label: string; perms: PermItem[] };
export type SiteItem = { id: string; name: string; icon: string | null };
export type Texts = { sitePerms: string; workspacePerms: string; applySites: string; scopeAll: string; scopeSome: string; selectAll: string; selectAllOf: string; remove: string; save: string; total: number; selectedCount: string; deleteHint: string };

// 권한 묶음의 모두 선택(체크, 가로줄, 빈칸)과 적용할 사이트 선택은 저장 전에 화면에서 바로 바뀌어야 해서 클라이언트에서 다룬다. 저장은 서버 액션이 폼 값(scope, site, perm)으로 한다
export default function GroupPerms({ siteSections, wsSections, sites, initialKeys, initialScope, initialSites, isNew, remove, tx }: {
  siteSections: Section[]; wsSections: Section[]; sites: SiteItem[]; initialKeys: string[]; initialScope: "all" | "selected"; initialSites: string[]; isNew: boolean;
  remove: (f: FormData) => Promise<void>; tx: Texts;
}) {
  const [keys, setKeys] = useState(() => new Set(initialKeys));
  const [scope, setScope] = useState(initialScope);
  const [picked, setPicked] = useState(() => new Set(initialSites));
  const flip = (set: Set<string>, k: string, on: boolean) => { const n = new Set(set); if (on) n.add(k); else n.delete(k); return n; };
  const setMany = (ks: string[], on: boolean) => setKeys((cur) => { const n = new Set(cur); for (const k of ks) { if (on) n.add(k); else n.delete(k); } return n; });

  const box = (s: Section) => {
    const on = s.perms.filter((p) => keys.has(p.key)).length;
    const all = on === s.perms.length;
    return (
      <fieldset key={s.label} className="q-fieldset">
        <legend>{s.label} <span>{on}/{s.perms.length}</span>
          <label className="q-all">
            <input type="checkbox" aria-label={tx.selectAllOf.replace("{name}", s.label)} checked={all} ref={(el) => { if (el) el.indeterminate = on > 0 && !all; }} onChange={() => setMany(s.perms.map((p) => p.key), !all)} />
            {tx.selectAll}
          </label>
        </legend>
        {s.perms.map((p) => (
          <label key={p.key} className="q-check perm tipw">
            <input type="checkbox" name="perm" value={p.key} checked={keys.has(p.key)} onChange={(e) => setKeys(flip(keys, p.key, e.target.checked))} aria-describedby={p.hint ? `gtip-${p.key}` : undefined} />
            <span className="q-check-text"><span>{p.label}</span><code>{p.key}</code></span>
            {p.hint && <span className="tip" role="tooltip" id={`gtip-${p.key}`}>{p.hint}</span>}
          </label>
        ))}
      </fieldset>
    );
  };

  return (
    <>
      <div className="q-ptitle"><h3>{tx.sitePerms}</h3></div>
      <div className="q-scope" role="group" aria-label={tx.applySites}>
        <h3>{tx.applySites}</h3>
        <div className="opts">
          <label className="q-radio"><input type="radio" name="scope" value="all" checked={scope === "all"} onChange={() => setScope("all")} />{tx.scopeAll}</label>
          <label className="q-radio"><input type="radio" name="scope" value="selected" checked={scope === "selected"} onChange={() => setScope("selected")} />{tx.scopeSome}</label>
        </div>
        {scope === "selected" && (
          <div className="q-sites">
            {sites.map((s) => (
              <label key={s.id} className={`q-pick${picked.has(s.id) ? " on" : ""}`}>
                <input type="checkbox" name="site" value={s.id} checked={picked.has(s.id)} onChange={(e) => setPicked(flip(picked, s.id, e.target.checked))} />
                <SiteIcon src={s.icon} name={s.name} />{s.name}
              </label>
            ))}
          </div>
        )}
      </div>
      <div className="q-checks">{siteSections.map(box)}</div>
      <div className="q-ptitle"><h3>{tx.workspacePerms}</h3></div>
      <div className="q-checks">{wsSections.map(box)}</div>
      <div className="q-actions">
        <button className="q-btn">{tx.save}</button>
        {!isNew && <button className="q-btn danger" formAction={remove} formNoValidate>{tx.remove}</button>}
        <span className="q-muted end q-num">{tx.selectedCount.replace("{count}", String(keys.size))}</span>
      </div>
      {!isNew && <p className="q-muted">{tx.deleteHint}</p>}
    </>
  );
}
