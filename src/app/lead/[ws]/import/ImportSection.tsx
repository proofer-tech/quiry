"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Icon from "@/components/console/Icon";
import SitePick from "@/components/console/SitePick";
import type { Locale } from "@/lib/i18n";
import type { ImportLabels } from "@/lib/import-props";

// 데이터 가져오기(설정 > 기본). 파일을 올리면 서버가 미리보기(DB 에 쓰지 않음)를 만들고, 사람이 누르면 조각으로 나눠 반영한다.
// 문구는 서버가 사전에서 골라 labels 로 내려 준다(자리표시자 {n} 등을 여기서 채운다).
type Kind = "contacts" | "conversations";
type ColTo = "name" | "email" | "phone" | "external_id" | "memo" | "site" | "tags" | "send_mail" | "send_mail_off_at" | "consent" | "consent_item" | "consent_status" | "consent_at" | "consent_version" | "field" | "new_field" | "memo_append" | "skip";
type ContactPv = { stibee?: { mail: "on" | "off" | null; ask: boolean; consent: number; no_date: number; blocked: "site" | null; ad: string[] }; cols: { header: string; to: ColTo; field?: string }[]; mail_off?: number; new_tags: number; new_tag_names?: string[]; unmatched_cols: string[]; site_missing_total: number; site: string | null };
type Summary = { contact?: ContactPv; first?: { conv: string; name: string; status: string; msgs: { who: string; at: string; body: string }[] }; locked_conversations?: number; kind: Kind; rows: number; new: number; updated: number; skipped: number; locked: number; conversations: number; messages: number; contacts_created: number };
type Preview = { token: string; file_name: string; summary: Summary; chunks: number; skips: { row: number; reason: string }[] };
export type Recent = { id: string; text: string; undoable: boolean } | null;

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m));

async function gzip(buf: ArrayBuffer): Promise<{ body: BodyInit; gz: boolean }> {
  if (typeof CompressionStream === "undefined") return { body: buf, gz: false };
  const s = new Blob([buf]).stream().pipeThrough(new CompressionStream("gzip"));
  return { body: await new Response(s).arrayBuffer(), gz: true };
}

export type Site = { id: string; name: string };
const BASE: ColTo[] = ["name", "email", "phone", "external_id", "memo"];
const PICK: Record<string, "field" | "memo" | "skip"> = { new_field: "field", memo_append: "memo", skip: "skip" };

// 열마다 들어가는 곳. 이름, 이메일, 휴대폰, 외부 ID 는 한 줄로 묶고 맞는 필드가 없는 열은 처리를 고르는 칸을 둔다
function colRows(cp: ContactPv, L: ImportLabels, extra: Record<string, string>, set: (h: string, v: string) => void, off: boolean) {
  const td = { padding: "9px 8px", borderTop: "var(--q-line-w) solid var(--q-line)", verticalAlign: "middle" } as const;
  const k = { color: "var(--q-muted)", marginRight: 6 } as const;
  const unm = new Set(cp.unmatched_cols);
  const base = cp.cols.filter((c) => BASE.includes(c.to)).map((c) => c.header);
  const rows: React.ReactNode[] = [];
  if (base.length) rows.push(<tr key="base"><td style={{ ...td, fontWeight: 700, width: 120 }}>{base.join(", ")}</td><td style={td}>{L["preview.toBase"]}</td></tr>);
  // 스티비 파일: 광고 동의 열 셋은 동의 기록 한 줄로, 나머지 건너뛰는 열은 건너뛰기 한 줄로 묶는다
  const ad = new Set(cp.stibee?.ad ?? []);
  const skipped = cp.stibee ? cp.cols.filter((c) => c.to === "skip" && !ad.has(c.header) && !unm.has(c.header)).map((c) => c.header) : [];
  for (const c of cp.cols) {
    if (BASE.includes(c.to)) continue;
    if (cp.stibee) {
      if (ad.has(c.header)) {
        if (c.header === cp.stibee.ad[0]) rows.push(<tr key="ad"><td style={{ ...td, fontWeight: 700, width: 120 }}>{c.header}</td><td style={td}><span className="q-tag" style={{ marginRight: 6 }}>{L["preview.consentRecord"]}</span>{L["preview.toConsent"]}</td></tr>);
        continue;
      }
      if (skipped.includes(c.header)) {
        if (c.header === skipped[0]) rows.push(<tr key="skip"><td style={{ ...td, fontWeight: 700, width: 120, color: "var(--q-muted)" }}>{skipped.join(", ")}</td><td style={td}>{L["preview.pickSkip"]}</td></tr>);
        continue;
      }
    }
    let to: React.ReactNode;
    if (unm.has(c.header)) {
      to = (
        <select className="q-input" aria-label={c.header} value={extra[c.header] ?? PICK[c.to] ?? "skip"} disabled={off} onChange={(e) => set(c.header, e.target.value)} style={{ width: "auto", height: 30, fontSize: 13 }}>
          <option value="field">{L["preview.pickField"]}</option><option value="memo">{L["preview.pickMemo"]}</option><option value="skip">{L["preview.pickSkip"]}</option>
        </select>
      );
    } else if (c.to === "tags") {
      to = <><span style={k}>{L["preview.toTags"]}</span>{cp.new_tags > 0 && <><span className="q-tags" style={{ display: "inline-flex", verticalAlign: "middle", maxWidth: "none" }}>{(cp.new_tag_names ?? []).map((n) => <span key={n} className="q-tag">{n}</span>)}</span><div style={{ color: "var(--q-ok, #2C7A47)", marginTop: 4 }}>{fill(L["preview.newTags"], { n: cp.new_tags })}</div></>}</>;
    } else if (c.to === "field") to = <><span style={k}>{L["preview.toField"]}</span>{c.field ?? c.header}</>;
    else if (c.to === "site") to = L["preview.toSite"];
    else if (c.to === "send_mail" || c.to === "send_mail_off_at") to = L["preview.toSendMail"];
    else if (c.to.startsWith("consent")) to = L["preview.consentRecord"];
    else to = L["preview.pickSkip"];
    rows.push(<tr key={c.header}><td style={{ ...td, fontWeight: 700, width: 120 }}>{c.header}</td><td style={td}>{to}</td></tr>);
  }
  return rows;
}

export default function ImportSection({ ws, locale, labels: L, recent, canContacts, canConversations, sites }: {
  ws: string; locale: Locale; labels: ImportLabels; recent: Recent; sites: Site[]; canContacts: boolean; canConversations: boolean;
}) {
  const router = useRouter();
  const base = `/api/console/${ws}/import`;
  const dlg = useRef<HTMLDialogElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const kindRef = useRef<Kind>("contacts");
  const fileRef = useRef<File | null>(null);
  const [site, setSite] = useState("");
  const [mail, setMail] = useState("");
  const [extra, setExtra] = useState<Record<string, "field" | "memo" | "skip">>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pv, setPv] = useState<Preview | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const fail = (code: string | undefined, message?: string) => {
    const m: Record<string, string> = { plan_gone: L["err.planGone"], undo_expired: L["err.undoExpired"], undo_done: L["err.undoDone"], not_found: L["err.notFound"], too_large: L["err.tooLarge"] };
    const blocked = code === "import_blocked" ? L["preview.stibeeBlockSite"] : undefined;
    setError(message ?? blocked ?? (code && m[code]) ?? L["err.failed"]);
  };

  function pick(kind: Kind) { kindRef.current = kind; picker.current?.click(); }

  // 같은 파일을 사이트, 열 처리 선택과 함께 다시 읽는다(미리보기는 DB 에 쓰지 않는다). 이전 계획은 버린다
  async function load(f: File, st: string, ex: Record<string, string>, prev?: string, ml = mail) {
    setError(null);
    setBusy(L.uploading);
    try {
      const { body, gz } = await gzip(await f.arrayBuffer());
      const qs = new URLSearchParams({ action: "preview", kind: kindRef.current, name: f.name });
      if (kindRef.current === "contacts") { if (st) qs.set("site", st); qs.set("extra_default", "field"); if (ml) qs.set("mail", ml); if (Object.keys(ex).length) qs.set("extra", JSON.stringify(ex)); }
      const r = await fetch(`${base}?${qs}`, { method: "POST", body, headers: gz ? { "x-gzip": "1" } : {} });
      const j = await r.json();
      if (!r.ok) return fail(j.error, j.message);
      if (prev) await post("cancel", { token: prev }).catch(() => null);
      setPv(j as Preview); setSite(st); setMail(ml); setExtra(ex as typeof extra);
      if (!dlg.current?.open) dlg.current?.showModal();
    } catch { fail(undefined); } finally { setBusy(null); if (picker.current) picker.current.value = ""; }
  }

  async function onFile(f: File | undefined) {
    if (!f) return;
    setError(null);
    if (f.size > 10 * 1024 * 1024) return fail("too_large");
    fileRef.current = f;
    await load(f, "", {}, undefined, "");
  }

  async function post(action: string, data: Record<string, unknown>) {
    const r = await fetch(`${base}?action=${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, j };
  }

  async function close(cancel: boolean) {
    if (cancel && pv) await post("cancel", { token: pv.token }).catch(() => null);
    dlg.current?.close(); setPv(null); setProgress(null);
  }

  // 조각을 0번부터 차례로 보낸다. 실패하면 같은 조각을 몇 번 다시 보낸다(서버가 같은 조각의 재전송은 한 번만 반영한다)
  async function apply() {
    if (!pv) return;
    setError(null);
    const total = Math.max(pv.chunks, 1);
    let importId: string | null = null;
    for (let n = 0; n < total; n++) {
      setProgress({ done: n, total });
      let res: { ok: boolean; j: { import_id?: string; error?: string; message?: string } } | null = null;
      for (let i = 0; i < 4 && !res?.ok; i++) {
        res = await post("apply", { token: pv.token, n, import_id: importId }).catch(() => null) ?? { ok: false, j: {} };
        if (!res.ok && res.j.error && res.j.error !== "server_error") break;
      }
      if (!res?.ok) { setProgress(null); return fail(res?.j.error, res?.j.message); }
      importId = res.j.import_id ?? importId;
    }
    await close(false);
    router.refresh();
  }

  async function undo() {
    if (!recent || !window.confirm(L.undoConfirm)) return;
    setError(null); setBusy(L.undo);
    const { ok, j } = await post("undo", { import_id: recent.id });
    setBusy(null);
    if (!ok) return fail(j.error);
    router.refresh();
  }

  const s = pv?.summary;
  const isConv = s?.kind === "conversations";
  const cp = s?.contact;
  const applyCount = s && !s.contact?.stibee?.blocked ? (isConv ? s.conversations : s.new + s.updated) : 0;
  const row = (kind: Kind, can: boolean) => can && (
    <div key={kind} style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", borderTop: "var(--q-line-w) solid var(--q-line)" }}>
      <div style={{ flex: 1, minWidth: 0 }}><b>{L[`${kind}.title`]}</b><div className="q-muted">{L[`${kind}.cols`]}</div></div>
      <a className="q-btn outline" href={`${base}?template=${kind}`}>{L.template}</a>
      <button type="button" className="q-btn" disabled={!!busy} onClick={() => pick(kind)}>{L.upload}</button>
    </div>
  );
  const linkBtn = { background: "none", border: 0, padding: 0, font: "inherit", cursor: "pointer" } as const;

  return (
    <section className="q-sec">
      <h2>{L.title}</h2>
      <span className="q-muted">{L.hint}</span>
      <div className="q-card" style={{ marginTop: 12 }}>
        {[row("contacts", canContacts), row("conversations", canConversations)].filter(Boolean).map((r, i) => (i === 0 ? <div key="first" style={{ marginTop: -1 }}>{r}</div> : r))}
      </div>
      <input ref={picker} type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} aria-label={L.upload} />
      {busy && <p className="q-muted" role="status">{busy}</p>}
      {error && !pv && <p className="q-err" role="alert">{error}</p>}
      {recent && (
        <p className="q-muted">
          {recent.text}{" "}
          {recent.undoable && <><button type="button" className="q-link" style={linkBtn} onClick={undo} disabled={!!busy}>{L.undo}</button> {L.undoHint}</>}
        </p>
      )}
      <dialog ref={dlg} onClose={() => setPv(null)} aria-labelledby="imp-title" className="q-dialog" style={{ margin: 0, width: "min(560px, calc(100% - 32px))", maxHeight: "calc(100% - 64px)", overflowY: "auto", color: "var(--q-ink)" }}>
        {pv && s && (
          <>
            <div className="q-dialog-head"><h2 id="imp-title">{L[`preview.${s.kind}`]}</h2><button type="button" className="q-icon-btn" aria-label={L.cancel} disabled={!!progress} onClick={() => close(true)}><Icon name="x" /></button></div>
            <div className="q-note" style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
              <b>{pv.file_name}</b><span className="q-muted">{fill(L["preview.rows"], { n: s.rows })}</span>
              <button type="button" className="q-link" style={{ ...linkBtn, marginLeft: "auto" }} disabled={!!progress} onClick={() => { close(true).then(() => pick(s.kind)); }}>{L["preview.other"]}</button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${isConv || cp?.stibee ? 4 : 3}, 1fr)`, gap: 8 }}>
              {(isConv
                ? [[s.conversations, L["preview.newConv"], 0], [s.messages, L["preview.messages"], 0], [s.contacts_created, L["preview.newContacts"], 0], [s.skipped, L["preview.skipped"], 1]]
                : [[s.new, L["preview.new"], 0], [s.updated, L["preview.updated"], 0], ...(cp?.stibee ? [[cp.stibee.consent, L["preview.stibeeMoved"], 0]] : []), [s.skipped, L["preview.skipped"], 1]]
              ).map(([n, l, bad]) => (
                <div key={String(l)} className="q-card" style={{ padding: "12px 14px" }}>
                  <b style={{ fontSize: 24, color: bad && Number(n) > 0 ? "var(--q-danger)" : undefined }}>{n}</b><div className="q-muted">{l}</div>
                </div>
              ))}
            </div>
            {cp?.stibee && <p style={{ margin: 0 }}><b>{L["preview.stibee"]}</b></p>}
            {cp?.stibee?.ask && (
              <fieldset style={{ border: 0, margin: 0, padding: 0, display: "grid", gap: 6 }} disabled={!!progress || !!busy}>
                <legend className="q-muted" style={{ padding: 0, marginBottom: 6 }}>{L["preview.stibeeWho"]}</legend>
                {([["on", "preview.stibeeOn", "preview.stibeeOnSub"], ["off", "preview.stibeeOff", "preview.stibeeOffSub"]] as const).map(([v, a, b]) => (
                  <label key={v} style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
                    <input type="radio" name="stibee-mail" checked={(cp.stibee!.mail ?? "on") === v} onChange={() => fileRef.current && load(fileRef.current, site, extra, pv.token, v)} />
                    <span><b>{L[a]}</b> <span className="q-muted">{L[b]}</span></span>
                  </label>
                ))}
                <p className="q-muted" style={{ margin: 0 }}>{L["preview.stibeeNote"]}</p>
              </fieldset>
            )}
            {cp && (
              <>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span className="q-muted">{L["preview.site"]}</span>
                  <div style={{ maxWidth: 280, ...(progress || busy ? { pointerEvents: "none", opacity: 0.5 } : null) }}>
                    {(() => {
                      const it = [{ key: "", name: L["preview.siteNone"], sub: null, icon: null, href: "#" }, ...sites.map((x) => ({ key: x.id, name: x.name, sub: null, icon: null, href: "#" }))];
                      return <SitePick locale={locale} variant="field" current={it.find((x) => x.key === site) ?? it[0]} items={it} footHref={`/console/${ws}/settings/sites/new`} onPick={(k) => fileRef.current && load(fileRef.current, k, extra, pv.token)} />;
                    })()}
                  </div>
                </div>
                <p className="q-muted" style={{ margin: "-6px 0 0" }}>{L["preview.siteNote"]}</p>
                {cp.stibee?.blocked && <p className="q-note warn" style={{ margin: 0 }}>{L["preview.stibeeBlockSite"]}</p>}
                {cp.stibee && !cp.stibee.blocked && cp.stibee.consent > 0 && <p className="q-muted" style={{ margin: 0 }}>{fill(L["preview.stibeeConsent"], { n: cp.stibee.consent })}</p>}
                {cp.stibee && cp.stibee.no_date > 0 && <p className="q-muted" style={{ margin: 0 }}>{fill(L["preview.stibeeNoDate"], { n: cp.stibee.no_date })}</p>}
                {cp.mail_off !== undefined && <p className="q-muted" style={{ margin: 0 }}>{fill(L["preview.mailOff"], { n: cp.mail_off })}</p>}
                {cp.site_missing_total > 0 && <p className="q-note warn" style={{ margin: 0 }}>{fill(L["preview.siteMissing"], { n: cp.site_missing_total })}</p>}
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--q-fs-help)" }}>
                  <thead><tr className="q-muted"><th align="left" style={{ padding: "6px 8px", fontWeight: 400 }}>{L["preview.colFile"]}</th><th align="left" style={{ padding: "6px 8px", fontWeight: 400 }}>{L["preview.colTo"]}</th></tr></thead>
                  <tbody>
                    {colRows(cp, L, extra, (h, v) => fileRef.current && load(fileRef.current, site, { ...extra, [h]: v }, pv.token), !!progress || !!busy)}
                  </tbody>
                </table>
                <p className="q-muted" style={{ margin: 0 }}>{L["preview.noteCols"]}</p>
              </>
            )}
            <p className="q-muted" style={{ margin: 0 }}>{L[isConv ? "preview.ruleConversations" : "preview.ruleContacts"]}</p>
            {isConv && s.first && (
              <div className="q-card" style={{ padding: "12px 14px" }}>
                <b>{L["preview.first"]}</b>
                <div className="q-muted">{fill(L["preview.firstHead"], { conv: s.first.conv, name: s.first.name, status: s.first.status })}</div>
                {s.first.msgs.map((m, i) => (
                  <div key={i} style={{ display: "flex", gap: 12, paddingTop: 6, fontSize: "var(--q-fs-help)" }}>
                    <b style={{ width: 72, flex: "none" }}>{m.who}</b><span className="q-muted" style={{ width: 112, flex: "none" }}>{m.at}</span><span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{m.body}</span>
                  </div>
                ))}
              </div>
            )}
            {s.locked > 0 && <p className="q-note warn" style={{ margin: 0 }}>{isConv ? fill(L["preview.lockedConv"], { n: s.locked, c: s.locked_conversations ?? 0 }) : fill(L["preview.locked"], { n: s.locked })}</p>}
            {s.skipped > 0 && (
              <>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--q-fs-help)" }}>
                  <thead><tr className="q-muted"><th align="left" style={{ width: 48, padding: "8px 0", fontWeight: 400 }}>{L["preview.rowCol"]}</th><th align="left" style={{ fontWeight: 400 }}>{L["preview.reasonCol"]}</th></tr></thead>
                  <tbody>{pv.skips.map((k) => <tr key={k.row} style={{ borderTop: "var(--q-line-w) solid var(--q-line)" }}><td className="q-muted" style={{ padding: "8px 0" }}>{k.row}</td><td>{k.reason}</td></tr>)}</tbody>
                </table>
                {s.skipped > pv.skips.length && <span className="q-muted">{fill(L["preview.moreSkips"], { n: s.skipped - pv.skips.length })}</span>}
                <a className="q-link" href={`${base}?skips=${pv.token}`}>{fill(L["preview.download"], { n: s.skipped })}</a>
              </>
            )}
            <p className="q-muted" style={{ margin: 0 }}>{isConv ? L["preview.noteConv"] : L.consent}</p>
            {error && <p className="q-err" role="alert" style={{ margin: 0 }}>{error}</p>}
            <div className="q-actions" style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="q-btn outline" disabled={!!progress} onClick={() => close(true)}>{L.cancel}</button>
              <button type="button" className="q-btn" disabled={!!progress || applyCount < 1} onClick={apply}>
                {progress ? fill(L.progress, { done: progress.done, total: progress.total }) : applyCount < 1 ? L.nothing : fill(L[`apply.${s.kind}${applyCount === 1 ? ".one" : ""}`], { n: applyCount })}
              </button>
            </div>
          </>
        )}
      </dialog>
    </section>
  );
}
