"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { t, type Locale } from "@/lib/i18n";
import { MAIL_DOMAIN } from "@/lib/mail-addr";
import { visibleRecords, shownValue, copyAll, bindZone, recStatus, txtState, dkimState, type Rec, type RecState } from "@/lib/send-domain-dns";

// 센드 메일 도메인: 추가, DNS 값 표(줄 복사, 전부 복사, BIND 복사), 상태와 다시 확인(시안 SendDomains). 서버 호출은 콘솔 op send-domain-* 를 쓴다.
// 소유 확인 TXT 를 표 맨 앞에 두고, 도메인 상태 옆에 TXT 와 DKIM 확인 상태를 따로 보인다. TXT 확인 전에는 DKIM 값이 아직 없다.
type Dom = { id: string; domain: string; status: "pending" | "verified" | "failed"; txt_status?: string | null; dkim_status: string | null; mail_from_status: string | null; dns_records: Rec[]; checked_at: string | null };
const REC_CHIP = { success: ["success", "ok"], failed: ["danger", "failed"], pending: ["memo", "seeking"] } as const;
const CHIP = { verified: "success", pending: "memo", failed: "danger" } as const;
const ICON = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>;
const I = (d: React.ReactNode) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const CHECK = I(<path d="M20 6 9 17l-5-5" />);
const WARN = I(<><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /><path d="M12 9v4M12 17h.01" /></>);
const INFO = I(<><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></>);
const SEND_ADDR = MAIL_DOMAIN.send;
const fmt = (iso: string | null, never: string) => (iso ? new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }) : never);

export default function SendDomains({ ws, locale, initial, limit, usedId, usedBy, manage }: { ws: string; locale: Locale; initial: Dom[]; limit: number | null; usedId: string | null; usedBy: string; manage: boolean }) {
  const T = (k: string, v?: Record<string, string>) => Object.entries(v ?? {}).reduce((s, [a, b]) => s.replace(`{${a}}`, b), t(locale, `settings.app.sd.${k}`));
  const chip = (st: RecState | null, label?: string) => { if (!st) return <span className="q-muted">-</span>; const [c, k] = REC_CHIP[st]; return <span className={`q-chip ${c}`}>{label ? `${label} ${T(k)}` : T(k)}</span>; };
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(initial.find((d) => d.status !== "verified")?.domain ?? initial[0]?.domain ?? null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const [copied, setCopied] = useState("");
  const [dc, setDc] = useState<{ supported?: boolean; provider?: string; url?: string | null }>({});
  const openRecs = initial.find((d) => d.domain === open)?.dns_records.length ?? 0; // TXT 확인 뒤 DKIM 값이 생기면 자동 넣기 URL 을 다시 받는다
  useEffect(() => {
    setDc({});
    if (!open) return;
    fetch(`/api/console/${ws}/send-domain-connect`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ domain: open }) }).then((r) => r.json()).then(setDc).catch(() => null);
  }, [ws, open, openRecs]);
  const full = limit !== null && initial.length >= limit;
  const call = async (op: string, domain: string) => {
    setBusy(true); setErr("");
    const r = await fetch(`/api/console/${ws}/${op}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ domain }) }).catch(() => null);
    setBusy(false);
    if (r?.ok) { router.refresh(); return true; }
    const code = ((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? "other";
    setErr(T(`err.${["domain_invalid", "domain_taken", "domain_limit", "locked"].includes(code) ? code : "other"}`));
    return false;
  };
  const copy = async (id: string, text: string) => { await navigator.clipboard?.writeText(text).catch(() => null); setCopied(id); setTimeout(() => setCopied(""), 1500); };
  const add = async () => { if (name.trim() && (await call("send-domain-add", name.trim()))) { setOpen(name.trim().toLowerCase().replace(/\.$/, "")); setName(""); setAdding(false); } };
  const cur = initial.find((d) => d.domain === open);
  const bad = initial.find((d) => d.status === "failed");
  const rows = cur ? visibleRecords(cur.dns_records, advanced) : [];
  return (
    <div>
      <header className="q-head"><div style={{ maxWidth: "none", flex: 1, minWidth: 0 }}><h1>{T("title")}</h1><p className="q-muted">{T("desc")}</p></div>
        {manage && <button type="button" className="q-btn primary" disabled={full || busy} onClick={() => { setAdding(!adding); setErr(""); }}>{T("add")}</button>}</header>
      {adding && <div className="q-actions" style={{ paddingBottom: 16 }}>
        <input className="q-input" style={{ width: 280 }} value={name} placeholder={T("ph")} aria-label={T("colDomain")} autoFocus onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void add(); }} />
        <button type="button" className="q-btn primary" disabled={busy || !name.trim()} onClick={() => void add()}>{T("addGo")}</button>
        <button type="button" className="q-btn" onClick={() => setAdding(false)}>{T("cancel")}</button></div>}
      {err && <p className="q-muted" role="alert" style={{ color: "var(--q-danger)", paddingBottom: 12 }}>{err}</p>}
      <section className="q-sec first">
        {initial.length ? (
          <div className="q-table-wrap"><table className="q-table"><thead><tr><th>{T("colDomain")}</th><th>{T("colStatus")}</th><th>{T("colSenders")}</th><th>{T("colChecked")}</th><th><span className="sr-only">{T("colAct")}</span></th></tr></thead><tbody>
            {initial.map((d) => (
              <tr key={d.id} style={d.domain === open ? { background: "var(--q-surface-soft)" } : undefined}>
                <td><b>{d.domain}</b></td>
                <td><span className="q-actions"><span className={`q-chip dot ${CHIP[d.status]}`}>{T(d.status)}</span>
                  {d.status !== "verified" && <>{chip(txtState(d), "TXT")}{txtState(d) === "success" && chip(dkimState(d), "DKIM")}</>}</span></td>
                <td className={usedId === d.id && usedBy ? "" : "q-muted"}>{usedId === d.id && usedBy ? usedBy : T("none")}</td>
                <td className="q-num q-muted">{fmt(d.checked_at, T("never"))}</td>
                <td style={{ textAlign: "right" }}><span className="q-actions" style={{ justifyContent: "flex-end" }}>
                  <button type="button" className="q-btn ghost xs" onClick={() => setOpen(d.domain)}>{T("dns")}</button>
                  {manage && d.status === "pending" && <button type="button" className="q-btn outline xs" disabled={busy} onClick={() => void call("send-domain-check", d.domain)}>{T("recheck")}</button>}
                  {manage && d.status === "failed" && <button type="button" className="q-btn danger xs" disabled={busy} onClick={() => { if (confirm(T("removeAsk"))) void call("send-domain-remove", d.domain); }}>{T("remove")}</button>}
                </span></td></tr>
            ))}
          </tbody></table></div>
        ) : <p className="q-muted">{T("empty")}</p>}
      </section>
      {cur && <section className="q-sec">
        <div className="q-sech"><h2>{T("dnsFor", { domain: cur.domain })}</h2><span className="q-tiny">{T("auto")}</span></div>
        {manage && dc.supported && dc.url && <div className="q-banner ok">{CHECK}<div className="q-bt"><b>{T("dcTitle", { domain: cur.domain, provider: dc.provider ?? "" })}</b>{T("dcBody")}</div>
          <div className="q-ba"><a className="q-btn xs" href={dc.url} rel="noopener noreferrer">{T("dcGo", { provider: dc.provider ?? "" })}</a></div></div>}
        {cur.status !== "verified" && txtState(cur) !== "success" && <div className="q-banner">{INFO}<div className="q-bt"><b>{T("txtTitle")}</b>{T("txtBody")}</div></div>}
        <div className="q-sech"><span className="q-muted">{T("manual")}</span><span className="q-actions">
          <button type="button" className="q-btn outline xs" onClick={() => void copy("all", copyAll(rows))}>{ICON}{copied === "all" ? T("copied") : T("copyAll")}</button>
          <button type="button" className="q-btn ghost xs" onClick={() => void copy("bind", bindZone(rows))}>{copied === "bind" ? T("copied") : T("copyBind")}</button></span></div>
        <div className="q-table-wrap"><table className="q-table q-dns"><thead><tr><th>{T("colType")}</th><th>{T("colName")}</th><th>{T("colValue")}</th><th>{T("colKind")}</th><th>{T("colState")}</th><th><span className="sr-only">{t(locale, "common.copy")}</span></th></tr></thead><tbody>
          {rows.map((r, i) => (
            <tr key={i}><td>{r.type}</td><td className="q-mono">{r.name}</td><td className="q-mono">{shownValue(r)}</td>
              <td><span className={`q-chip${r.required ? " brand" : ""}`}>{T(r.required ? "required" : "recommended")}</span></td>
              <td>{chip(recStatus(r.purpose, cur.dkim_status, cur.mail_from_status, cur.txt_status))}</td>
              <td style={{ textAlign: "right" }}><button type="button" className="q-copy" aria-label={T("copyRow", { name: r.name })} title={copied === `r${i}` ? T("copied") : t(locale, "common.copy")} onClick={() => void copy(`r${i}`, shownValue(r))}>{ICON}</button></td></tr>
          ))}
        </tbody></table></div>
        <p className="q-muted">{T("recNote")}</p>
        <p className="q-tiny">{T("dcNote")}</p>
        <details className="q-details" open={advanced} onToggle={(e) => setAdvanced((e.target as HTMLDetailsElement).open)}>
          <summary>{T("adv")}</summary><div className="q-details-body"><p className="q-muted">{T("advNote")}</p></div></details>
      </section>}
      <section className="q-sec">
        {bad && <div className="q-banner dg">{WARN}<div className="q-bt"><b>{T("failTitle", { domain: bad.domain })}</b>{T("failBody")}</div></div>}
        <div className="q-banner">{INFO}<div className="q-bt"><b>{T("dropTitle")}</b>{T("dropBody")}</div></div>
        <p className="q-muted">{T("rule")} {limit !== null ? T("freeLimit") : ""} {T("test", { addr: SEND_ADDR })}</p>
      </section>
    </div>
  );
}
