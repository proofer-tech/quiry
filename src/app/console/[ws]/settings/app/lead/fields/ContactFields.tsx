"use client";

import { useState } from "react";
import { useConsoleAction } from "@/hooks/useConsoleAction";
import { t, tn, type Locale } from "@/lib/i18n";

type Kind = "text" | "number" | "date" | "select" | "link";
export type Act =
  | { op: "fieldCreate"; name: string; kind: Kind; options?: string[] }
  | { op: "fieldUpdate"; id: string; name?: string; kind?: Kind; options?: string[] }
  | { op: "fieldReorder"; ids: string[] }
  | { op: "fieldDelete" | "fieldRestore"; id: string }
  | { op: "tagCreate"; name: string }
  | { op: "tagUpdate"; id: string; name?: string; color?: string }
  | { op: "tagMerge"; from: string; into: string }
  | { op: "tagDelete"; id: string };
type F = { id: string; name: string; kind: Kind; options: string[]; count: number };
type Tg = { id: string; name: string; color: string; count: number };

const KINDS: Kind[] = ["text", "number", "date", "select", "link"];
// 태그 색 이름 -> 점 색(시안 수치). 목록은 DB 검사 제약과 같다.
export const TAG_HEX: Record<string, string> = { sky: "#0A7BC4", teal: "#0E7581", violet: "#6E56CF", yellow: "#B7791F", pink: "#D6336C", orange: "#C2570C", green: "#2C7A47", red: "#D92D20", blue: "#344FE0", gray: "#5B6172" };
const PLUS = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;
const GRIP = <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ width: 16, height: 16, color: "#B4B9C6", verticalAlign: -3, cursor: "grab" }}><circle cx="9" cy="6" r="1.5" /><circle cx="15" cy="6" r="1.5" /><circle cx="9" cy="12" r="1.5" /><circle cx="15" cy="12" r="1.5" /><circle cx="9" cy="18" r="1.5" /><circle cx="15" cy="18" r="1.5" /></svg>;
const opts = (s: string) => [...new Set(s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean))];

export default function ContactFields({ locale, act, canFields, canTags, fields, gone, tags, memberCount }: {
  locale: Locale; act: (a: Act) => Promise<{ error?: string }>; canFields: boolean; canTags: boolean; fields: F[]; memberCount: number; gone: { id: string; name: string }[]; tags: Tg[];
}) {
  const T = (k: string, v?: Record<string, string | number>) => t(locale, k, v);
  const { pending, error, run } = useConsoleAction();
  const go = (a: Act, after?: () => void) => run(async () => { const r = await act(a); if (r.error) throw new Error(r.error); after?.(); }, { refresh: true });

  // 필드: 추가 줄, 편집 중인 줄, 끌어서 순서
  const [adding, setAdding] = useState(false);
  const [nf, setNf] = useState({ name: "", kind: "text" as Kind, options: "" });
  const [editing, setEditing] = useState<string | null>(null);
  const [ef, setEf] = useState({ name: "", kind: "text" as Kind, options: "" });
  const [order, setOrder] = useState<string[] | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const ids = fields.map((f) => f.id);
  const shown = order && order.length === ids.length && order.every((i) => ids.includes(i)) ? order.map((i) => fields.find((f) => f.id === i)!) : fields;
  const drop = (over: string) => {
    if (!drag || drag === over) return;
    const cur = shown.map((f) => f.id), a = cur.indexOf(drag), b = cur.indexOf(over);
    cur.splice(a, 1); cur.splice(b, 0, drag);
    setOrder(cur); setDrag(null);
    go({ op: "fieldReorder", ids: cur });
  };

  // 태그: 새 이름, 이름과 색 편집, 합치기
  const [addingTag, setAddingTag] = useState(false);
  const [ntag, setNtag] = useState("");
  const [te, setTe] = useState<{ id: string; name: string; color: string } | null>(null);
  const [merge, setMerge] = useState<{ id: string; into: string } | null>(null);

  const kindLabel = (k: Kind) => T(`settings.cf.kind.${k}`);
  const dim = pending ? { opacity: 0.6 } : undefined;
  return (
    <div style={dim}>
      {error && <p className="q-note warn" role="alert" style={{ marginBottom: 16 }}>{error}</p>}
      <section className="q-sec" style={{ borderTop: 0, paddingTop: 0 }}>
        <div className="q-sech"><h2>{T("settings.cf.fields")}</h2>
          {canFields && <button type="button" className="q-btn outline xs" onClick={() => setAdding(true)}>{PLUS}{T("settings.cf.addField")}</button>}
        </div>
        <p className="q-muted">{T("settings.cf.fieldsDesc")}</p>
        {!canFields && <p className="q-note">{T("settings.cf.readOnlyFields")}</p>}
        <div className="q-table-wrap">
          <table className="q-table">
            <thead><tr><th /><th>{T("common.name")}</th><th>{T("settings.cf.kind")}</th><th className="is-num">{T("settings.cf.withValue")}</th><th><span className="sr-only">{T("settings.notifications.colActions")}</span></th></tr></thead>
            <tbody>
              <tr>
                <td style={{ width: 36, paddingRight: 0 }} />
                <td><b>{T("console.common.userId")}</b><span className="q-chip" style={{ marginLeft: 8 }}>{T("settings.cf.fixed")}</span></td>
                <td>{kindLabel("text")}</td>
                <td className="is-num">{tn(locale, "settings.cf.people", memberCount)}</td>
                <td />
              </tr>
              {shown.map((f) => editing === f.id ? (
                <tr key={f.id}><td colSpan={5}>
                  <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 160px auto", gap: 8, alignItems: "center" }}>
                    <input className="q-input" value={ef.name} maxLength={40} onChange={(e) => setEf({ ...ef, name: e.target.value })} aria-label={T("settings.cf.fieldName")} />
                    <select className="q-input" value={ef.kind} onChange={(e) => setEf({ ...ef, kind: e.target.value as Kind })} aria-label={T("settings.cf.kind")}>{KINDS.map((k) => <option key={k} value={k}>{kindLabel(k)}</option>)}</select>
                    <span className="q-actions">
                      <button type="button" className="q-btn xs" disabled={pending || !ef.name.trim()} onClick={() => go({ op: "fieldUpdate", id: f.id, name: ef.name, kind: ef.kind, options: ef.kind === "select" ? opts(ef.options) : undefined }, () => setEditing(null))}>{T("common.save")}</button>
                      <button type="button" className="q-btn ghost xs" onClick={() => setEditing(null)}>{T("common.cancel")}</button>
                    </span>
                  </div>
                  {ef.kind === "select" && <input className="q-input" style={{ marginTop: 8 }} value={ef.options} onChange={(e) => setEf({ ...ef, options: e.target.value })} placeholder={T("settings.cf.optionsPh")} aria-label={T("settings.cf.options")} />}
                </td></tr>
              ) : (
                <tr key={f.id} draggable={canFields} onDragStart={() => setDrag(f.id)} onDragOver={(e) => canFields && e.preventDefault()} onDrop={() => drop(f.id)} onDragEnd={() => setDrag(null)}>
                  <td style={{ width: 36, paddingRight: 0 }}>{canFields && GRIP}</td>
                  <td><b>{f.name}</b></td>
                  <td>{kindLabel(f.kind)}{f.kind === "select" && <span className="q-chips" style={{ display: "inline-flex", marginLeft: 8 }}>{f.options.map((o) => <span key={o} className="q-chip">{o}</span>)}</span>}</td>
                  <td className="is-num">{tn(locale, "settings.cf.people", f.count)}</td>
                  <td style={{ textAlign: "right" }}>{canFields && <span className="q-actions" style={{ justifyContent: "flex-end" }}>
                    <button type="button" className="q-btn ghost xs" onClick={() => { setEditing(f.id); setEf({ name: f.name, kind: f.kind, options: f.options.join(", ") }); }}>{T("common.edit")}</button>
                    <button type="button" className="q-btn danger xs" disabled={pending} onClick={() => go({ op: "fieldDelete", id: f.id })}>{T("settings.cf.delete")}</button>
                  </span>}</td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={5} className="q-muted">{T("settings.cf.fieldsEmpty")}</td></tr>}
            </tbody>
          </table>
          {adding && canFields && (
            <div style={{ padding: "14px 16px", borderTop: "var(--q-hair) solid var(--q-line)", background: "var(--q-surface-soft)" }}>
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 160px auto", gap: 8, alignItems: "center" }}>
                <input className="q-input" value={nf.name} maxLength={40} autoFocus onChange={(e) => setNf({ ...nf, name: e.target.value })} aria-label={T("settings.cf.newFieldName")} />
                <select className="q-input" value={nf.kind} onChange={(e) => setNf({ ...nf, kind: e.target.value as Kind })} aria-label={T("settings.cf.kind")}>{KINDS.map((k) => <option key={k} value={k}>{kindLabel(k)}</option>)}</select>
                <span className="q-actions">
                  <button type="button" className="q-btn xs" disabled={pending || !nf.name.trim()} onClick={() => go({ op: "fieldCreate", name: nf.name, kind: nf.kind, options: nf.kind === "select" ? opts(nf.options) : undefined }, () => { setAdding(false); setNf({ name: "", kind: "text", options: "" }); })}>{T("common.add")}</button>
                  <button type="button" className="q-btn ghost xs" onClick={() => setAdding(false)}>{T("common.cancel")}</button>
                </span>
              </div>
              {nf.kind === "select" && <input className="q-input" style={{ marginTop: 8 }} value={nf.options} onChange={(e) => setNf({ ...nf, options: e.target.value })} placeholder={T("settings.cf.optionsPh")} aria-label={T("settings.cf.options")} />}
            </div>
          )}
        </div>
        <p className="q-muted">{T("settings.cf.fieldsNote")}</p>
        {gone.length > 0 && (
          <div className="q-note">
            <b>{T("settings.cf.goneTitle")}</b>
            {gone.map((g) => (
              <div key={g.id} className="q-actions" style={{ marginTop: 6 }}>
                <span>{g.name}</span>
                {canFields && <button type="button" className="q-btn outline xs" disabled={pending} onClick={() => go({ op: "fieldRestore", id: g.id })}>{T("settings.cf.restore")}</button>}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="q-sec">
        <div className="q-sech"><h2>{T("settings.cf.tags")}</h2>
          {canTags && <button type="button" className="q-btn outline xs" onClick={() => setAddingTag(true)}>{PLUS}{T("settings.cf.addTag")}</button>}
        </div>
        <p className="q-muted">{T("settings.cf.tagsDesc")}</p>
        {!canTags && <p className="q-note">{T("settings.cf.readOnlyTags")}</p>}
        <div className="q-table-wrap">
          <table className="q-table">
            <thead><tr><th>{T("settings.cf.tag")}</th><th className="is-num">{T("settings.cf.customers")}</th><th><span className="sr-only">{T("settings.notifications.colActions")}</span></th></tr></thead>
            <tbody>
              {tags.map((g) => te?.id === g.id ? (
                <tr key={g.id}><td colSpan={3}>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                    <input className="q-input" style={{ maxWidth: 260 }} value={te.name} maxLength={40} autoFocus onChange={(e) => setTe({ ...te, name: e.target.value })} aria-label={T("settings.cf.tagName")} />
                    <span role="radiogroup" aria-label={T("settings.cf.color")} style={{ display: "inline-flex", gap: 6 }}>
                      {Object.entries(TAG_HEX).map(([k, hex]) => (
                        <button key={k} type="button" role="radio" aria-checked={te.color === k} aria-label={T(`settings.cf.color.${k}`)} onClick={() => setTe({ ...te, color: k })}
                          style={{ width: 22, height: 22, borderRadius: "50%", background: hex, border: 0, cursor: "pointer", boxShadow: te.color === k ? `0 0 0 2px #fff, 0 0 0 4px ${hex}` : "none" }} />
                      ))}
                    </span>
                    <span className="q-actions">
                      <button type="button" className="q-btn xs" disabled={pending || !te.name.trim()} onClick={() => go({ op: "tagUpdate", id: g.id, name: te.name, color: te.color }, () => setTe(null))}>{T("common.save")}</button>
                      <button type="button" className="q-btn ghost xs" onClick={() => setTe(null)}>{T("common.cancel")}</button>
                    </span>
                  </div>
                </td></tr>
              ) : merge?.id === g.id ? (
                <tr key={g.id}><td colSpan={3}>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                    <span>{T("settings.cf.mergeInto", { name: g.name })}</span>
                    <select className="q-input" style={{ width: "auto" }} value={merge.into} onChange={(e) => setMerge({ id: g.id, into: e.target.value })} aria-label={T("settings.cf.mergeTarget")}>
                      <option value="">{T("settings.cf.pick")}</option>
                      {tags.filter((x) => x.id !== g.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>
                    <span className="q-actions">
                      <button type="button" className="q-btn xs" disabled={pending || !merge.into} onClick={() => go({ op: "tagMerge", from: g.id, into: merge.into }, () => setMerge(null))}>{T("settings.cf.merge")}</button>
                      <button type="button" className="q-btn ghost xs" onClick={() => setMerge(null)}>{T("common.cancel")}</button>
                    </span>
                  </div>
                  <p className="q-muted" style={{ marginTop: 6 }}>{T("settings.cf.mergeNote")}</p>
                </td></tr>
              ) : (
                <tr key={g.id}>
                  <td><span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}><span style={{ width: 10, height: 10, borderRadius: "50%", flex: "none", background: TAG_HEX[g.color] ?? TAG_HEX.gray }} /><b>{g.name}</b></span></td>
                  <td className="is-num">{tn(locale, "settings.cf.people", g.count)}</td>
                  <td style={{ textAlign: "right" }}>{canTags && <span className="q-actions" style={{ justifyContent: "flex-end" }}>
                    <button type="button" className="q-btn ghost xs" onClick={() => setTe({ id: g.id, name: g.name, color: g.color })}>{T("settings.cf.nameAndColor")}</button>
                    <button type="button" className="q-btn ghost xs" disabled={tags.length < 2} onClick={() => setMerge({ id: g.id, into: "" })}>{T("settings.cf.merge")}</button>
                    <button type="button" className="q-btn danger xs" disabled={pending} onClick={() => { if (confirm(T("settings.cf.confirmDeleteTag", { name: g.name, count: g.count }))) go({ op: "tagDelete", id: g.id }); }}>{T("settings.cf.delete")}</button>
                  </span>}</td>
                </tr>
              ))}
              {!tags.length && <tr><td colSpan={3} className="q-muted">{T("settings.cf.tagsEmpty")}</td></tr>}
            </tbody>
          </table>
          {addingTag && canTags && (
            <div className="q-actions" style={{ padding: "14px 16px", borderTop: "var(--q-hair) solid var(--q-line)", background: "var(--q-surface-soft)" }}>
              <input className="q-input" style={{ maxWidth: 260 }} value={ntag} maxLength={40} autoFocus onChange={(e) => setNtag(e.target.value)} aria-label={T("settings.cf.newTagName")} />
              <button type="button" className="q-btn xs" disabled={pending || !ntag.trim()} onClick={() => go({ op: "tagCreate", name: ntag }, () => { setAddingTag(false); setNtag(""); })}>{T("common.add")}</button>
              <button type="button" className="q-btn ghost xs" onClick={() => setAddingTag(false)}>{T("common.cancel")}</button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
