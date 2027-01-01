"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import SiteIcon from "@/components/console/SiteIcon";
import { SaveStatus } from "@/components/console/SaveStatus";
import type { SaveState } from "@/hooks/useSaveState";
import { t, type Locale } from "@/lib/i18n";
import { foreignValues } from "@/lib/send-blocks";
import { saveSenderCard, deleteSenderCard } from "./actions";

// 보내는 사람 화면(시안 SendSenders). 사이트마다 하나, 묶음은 Business, 주소 도메인은 인증된 것만, 문자 번호는 준비 중이라 막혀 있다.
export type SenderView = { id: string; name: string; local_part: string; domain_id: string; sites: string[]; reply_to: string; company: string; footer_address: string; contact: string; legacy?: boolean };
type Site = { id: string; name: string; icon: string | null };
type Domain = { id: string; domain: string; verified: boolean };
type Extra = { company: string; address: string; contact: string; reply_to: string; unsub_text: string };
type Props = { ws: string; locale: Locale; senders: SenderView[]; sites: Site[]; domains: Domain[]; partner: boolean; extra: Extra; manage: boolean; multiSite: boolean };

const NEW = "new";
export default function SendSenders({ ws, locale, senders, sites, domains, partner, extra, manage, multiSite }: Props) {
  const T = (k: string, v?: Record<string, string | number>) => t(locale, `settings.app.sdr.${k}`, v);
  const router = useRouter();
  const verified = domains.filter((d) => d.verified);
  const taken = new Set(senders.flatMap((s) => s.sites));
  const [sel, setSel] = useState<string>(senders[0]?.id ?? NEW);
  const [bundle, setBundle] = useState(false);
  const cur = senders.find((s) => s.id === sel);
  // 맨 처음 사람의 네 칸은 워크스페이스 공통 값이다. 보내는 사람이 아직 없으면(legacy 포함) 지금 만드는 사람이 맨 처음이다
  const isFirst = (s?: SenderView) => !senders.some((o) => !o.legacy) || s?.id === senders[0].id;
  const blank = (): Omit<SenderView, "id"> => ({ name: "", local_part: "", domain_id: verified[0]?.id ?? "", sites: [], reply_to: "", company: "", footer_address: "", contact: "" });
  const form = (s?: SenderView) => { const b = s ?? blank(); return isFirst(s) ? { ...b, reply_to: b.reply_to || extra.reply_to, company: b.company || extra.company, footer_address: b.footer_address || extra.address, contact: b.contact || extra.contact } : b; };
  const [v, setV] = useState<Omit<SenderView, "id">>(() => form(cur));
  const [x, setX] = useState<Extra>(extra);
  const [state, setState] = useState<SaveState>("idle");
  const [err, setErr] = useState<string | null>(null);
  const addrOf = (s: SenderView) => { const d = domains.find((d) => d.id === s.domain_id); return d ? `${s.local_part}@${d.domain}` : ""; };
  const pick = (id: string, asBundle = false) => { const s = senders.find((s) => s.id === id); setSel(id); setBundle(asBundle); setV(form(s)); setState("idle"); setErr(null); };
  const set = (p: Partial<typeof v>) => { setV({ ...v, ...p }); setState("idle"); setErr(null); };
  const isNew = !cur || cur.legacy;
  const multi = bundle || v.sites.length > 1;
  const free = sites.filter((s) => !taken.has(s.id) || v.sites.includes(s.id) || cur?.sites.includes(s.id));
  const toggle = (id: string) => set({ sites: multi ? (v.sites.includes(id) ? v.sites.filter((i) => i !== id) : [...v.sites, id]) : [id] });
  const submit = async () => {
    setState("saving"); setErr(null);
    const r = await saveSenderCard(ws, { ...v, address: v.footer_address, unsub_text: x.unsub_text, id: cur?.id }).catch(() => ({ ok: false } as { ok: boolean; code?: string }));
    setState(r.ok ? "saved" : "error");
    if (r.ok) router.refresh(); else if (r.code) setErr(T(`err.${r.code}`));
  };
  const remove = async () => { if (cur && !cur.legacy && (await deleteSenderCard(ws, cur.id)).ok) { pick(NEW); router.refresh(); } };
  const siteNames = v.sites.map((id) => sites.find((s) => s.id === id)?.name).filter(Boolean).join(", ");
  const off = !manage;
  const first = isFirst(cur);
  // 고른 사이트에 공통 값이 쓰이지 않으면 흐린 글자와 "공통 값으로 나가요" 안내를 뺀다. 사이트를 고르기 전에는 맨 처음 사람에게 사이트가 있으면 쓰이지 않는다고 본다
  const firstSites = senders[0]?.sites ?? [];
  const domainSites = senders.find((s) => verified.some((d) => d.id === s.domain_id))?.sites ?? [];
  const foreign = !first && multiSite && (v.sites.length ? v.sites.some((id) => foreignValues(firstSites, domainSites, id)) : firstSites.length > 0);
  const note = first ? (multiSite && v.sites.length ? "note" : "firstNote") : foreign ? "ownNote" : "companyNote";
  return (
    <div>
      <header className="q-head"><div style={{ maxWidth: "none" }}><h1>{T("title")}</h1><p className="q-muted">{T("lead")}</p></div>
        <button type="button" className="q-btn outline" disabled={!partner || !manage} title={partner ? undefined : T("partnerOnly")} onClick={() => pick(NEW, true)}>{T("bundle")} <span className="q-partner">Business</span></button></header>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,360px) minmax(0,1fr)", gap: 24, alignItems: "start" }}>
        <div className="q-card" role="list">
          {senders.map((s, i) => {
            const d = domains.find((d) => d.id === s.domain_id);
            const first = sites.find((st) => st.id === s.sites[0]);
            return (
              <a key={s.id} role="listitem" href="#" aria-current={sel === s.id} onClick={(e) => { e.preventDefault(); pick(s.id); }} style={{ display: "flex", flexDirection: "column", gap: 4, padding: "14px 16px", borderTop: i ? "var(--q-line-w) solid var(--q-line)" : 0, background: sel === s.id ? "var(--q-primary-soft)" : undefined }}>
                <b style={{ display: "flex", alignItems: "center", gap: 8 }}>{first && <SiteIcon src={first.icon} name={first.name} />}{s.name || T("noName")}{i === 0 && <span className="q-chip">{T("default")}</span>}</b>
                <small className="q-muted">{addrOf(s)}{d && !d.verified ? ` · ${T("domainPending")}` : ""}</small>
              </a>
            );
          })}
          {manage && <a role="listitem" href="#" aria-current={sel === NEW} onClick={(e) => { e.preventDefault(); pick(NEW); }} style={{ display: "block", padding: "14px 16px", borderTop: senders.length ? "var(--q-line-w) solid var(--q-line)" : 0, background: sel === NEW ? "var(--q-primary-soft)" : undefined }}>{T("add")}</a>}
          <div style={{ padding: "14px 16px", background: "var(--q-surface-soft)", borderTop: "var(--q-line-w) solid var(--q-line)" }}><small className="q-muted">{T("partnerNote")}</small></div>
        </div>
        <form className="q-card" onSubmit={(e) => { e.preventDefault(); if (manage) void submit(); }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "16px 20px", borderBottom: "var(--q-line-w) solid var(--q-line)" }}><h3 style={{ margin: 0, fontSize: 15 }}>{v.name || T("new")}</h3>{siteNames && <span className="q-chip">{T("site", { n: siteNames })}</span>}</div>
          <div style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: 14 }}>
            {isNew && <div className="q-frow top"><span className="lbl">{multi ? T("sites") : T("siteOne")}</span><span className="q-field">
              {free.map((s) => (<label key={s.id} className="q-check"><input type={multi ? "checkbox" : "radio"} name="site" checked={v.sites.includes(s.id)} disabled={off} onChange={() => toggle(s.id)} /> {s.name}</label>))}
              {!free.length && <span className="q-muted">{T("noSite")}</span>}</span></div>}
            <label className="q-frow"><span className="lbl">{T("name")}</span><input className="q-input" value={v.name} maxLength={40} disabled={off} onChange={(e) => set({ name: e.target.value })} /></label>
            <div className="q-frow"><span className="lbl">{T("addr")}</span><span className="q-actions">
              <input className="q-input" style={{ width: 160 }} value={v.local_part} aria-label={T("local")} disabled={off} onChange={(e) => set({ local_part: e.target.value })} /><span>@</span>
              <select className="q-input" style={{ width: "auto" }} aria-label={T("domain")} value={v.domain_id} disabled={off} onChange={(e) => set({ domain_id: e.target.value })}>
                {!v.domain_id && <option value="">{T("domainNone")}</option>}
                {domains.map((d) => <option key={d.id} value={d.id} disabled={!d.verified}>{d.domain}{d.verified ? "" : ` (${T("domainPendingShort")})`}</option>)}
              </select></span></div>
            {!verified.length && <p className="q-muted">{T("noDomain")}</p>}
            <label className="q-frow"><span className="lbl">{T("reply")}</span><input className="q-input" type="email" value={v.reply_to} placeholder={first || foreign ? undefined : extra.reply_to} maxLength={254} disabled={off} onChange={(e) => set({ reply_to: e.target.value })} /></label>
            <hr style={{ border: 0, borderTop: "var(--q-line-w) solid var(--q-line)", width: "100%", margin: "4px 0" }} />
            <p className="q-muted" style={{ fontSize: 12 }}>{T(note)}</p>
            {([["company", "company", 100], ["address", "footer_address", 200], ["contact", "contact", 100]] as const).map(([lbl, k, max]) => (
              <label key={k} className="q-frow"><span className="lbl">{T(lbl)}</span><input className={`q-input${k === "contact" ? " q-num" : ""}`} value={v[k]} placeholder={first || foreign ? undefined : extra[lbl]} maxLength={max} disabled={off} onChange={(e) => set({ [k]: e.target.value })} /></label>))}
            <label className="q-frow top"><span className="lbl">{T("unsub")}</span><textarea className="q-textarea" rows={2} maxLength={200} value={x.unsub_text} disabled={off} onChange={(e) => { setX({ ...x, unsub_text: e.target.value }); setState("idle"); }} /></label>
            <hr style={{ border: 0, borderTop: "var(--q-line-w) solid var(--q-line)", width: "100%", margin: "4px 0" }} />
            <div className="q-frow"><span className="lbl">{T("sms")}</span><span className="q-actions"><select className="q-input" style={{ width: "auto" }} disabled aria-label={T("sms")}><option>{T("smsSoon")}</option></select><span className="q-partner">Business</span></span></div>
            {err && <p className="q-muted" role="alert">{err}</p>}
            {manage ? <div className="q-actions"><button className="q-btn" disabled={state === "saving"}>{t(locale, "common.save")}</button><span className="q-muted">{T("saveNote")}</span><SaveStatus state={state} failKey="settings.app.ss.saveFailed" locale={locale} />
              {cur && !cur.legacy && <button type="button" className="q-btn danger" style={{ marginLeft: "auto" }} onClick={() => void remove()}>{T("remove")}</button>}</div>
              : <p className="q-muted">{t(locale, "settings.app.ss.readOnly")}</p>}
          </div>
        </form>
      </div>
    </div>
  );
}
