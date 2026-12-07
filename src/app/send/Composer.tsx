"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import LkIcon from "@/app/link/LkIcon";
import Icon from "@/components/console/Icon";
import { cleanBlocks, preflight, renderMail, type Block, type Sender } from "@/lib/send-blocks";
import type { Audience } from "@/lib/send-data";
import { confirmSendAction, previewAudienceAction, saveDraftAction, saveSenderAction, testSendAction, type AudiencePreview } from "./actions";

// 메일 작성(시안 NewsCompose), 받는 사람 고르기(NewsImport), 보내기(NewsSend). 한 화면에서 창으로 이어진다.
// 문구는 서버가 사전에서 골라 T 로 넘긴다. 자동 저장은 고친 뒤 0.8초에 한 번이다.
type Props = {
  ws: string; id: string; subject: string; preheader: string; blocks: Block[]; audience: Audience; testSentAt: string | null;
  sender: Sender; brandName: string; hideBrand: boolean; linkOn: boolean; canDeliver: boolean; accountEmail: string;
  tags: { id: string; name: string }[]; T: Record<string, string>; locale: "ko" | "en";
};
const f = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));
const EMAIL = /[^\s@<>,;\x22\x27]+@[^\s@<>,;\x22\x27]+\.[^\s@<>,;\x22\x27]+/;

// 파일(CSV, 텍스트)과 붙여 넣은 글에서 주소를 뽑는다. 한 줄에 주소 하나, 같은 줄의 다른 칸은 이름으로 본다
export function parseEmails(text: string): { email: string; name?: string }[] {
  const out: { email: string; name?: string }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const cells = line.split(/[,\t;]/).map((c) => c.trim().replace(/^"|"$/g, ""));
    const at = cells.findIndex((c) => EMAIL.test(c) && c === (c.match(EMAIL)?.[0] ?? ""));
    if (at < 0) {
      const m = line.match(EMAIL);
      if (m) out.push({ email: m[0].toLowerCase() });
      continue;
    }
    const name = cells.find((c, i) => i !== at && c && !EMAIL.test(c));
    out.push({ email: cells[at].toLowerCase(), name });
  }
  return out;
}

export default function Composer(p: Props) {
  const { T, ws, id } = p;
  const router = useRouter();
  const [subject, setSubject] = useState(p.subject);
  const [preheader, setPreheader] = useState(p.preheader);
  const [blocks, setBlocks] = useState<Block[]>(p.blocks.length ? p.blocks : [{ type: "text", text: "" }]);
  const [audience, setAudience] = useState<Audience>(p.audience.mode ? p.audience : { mode: "contacts", tag_ids: [], has_email: true });
  const [sender, setSender] = useState<Sender>(p.sender);
  const [saved, setSaved] = useState<{ at: string } | { err: string } | null>(null);
  const [view, setView] = useState<"mobile" | "desktop">("desktop");
  const [dlg, setDlg] = useState<null | "audience" | "send" | "sender">(null);
  const [testMsg, setTestMsg] = useState<string | null>(p.testSentAt ? f(T.testDone, { time: new Date(p.testSentAt).toLocaleString(p.locale === "ko" ? "ko-KR" : "en-US", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) }) : null);
  const [toast, setToast] = useState<string | null>(null);
  const [count, setCount] = useState<AudiencePreview | null>(null);
  const dirty = useRef(false);
  const first = useRef(true);

  const say = (m: string) => { setToast(m); setTimeout(() => setToast(null), 3200); };

  // 자동 저장
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    dirty.current = true;
    const h = setTimeout(async () => {
      const r = await saveDraftAction(ws, id, { subject, preheader, blocks, audience });
      dirty.current = false;
      setSaved(r.ok ? { at: r.at } : { err: r.code });
    }, 800);
    return () => clearTimeout(h);
  }, [subject, preheader, blocks, audience, ws, id]);
  useEffect(() => {
    const on = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault(); };
    window.addEventListener("beforeunload", on);
    return () => window.removeEventListener("beforeunload", on);
  }, []);

  const flush = useCallback(async () => {
    const r = await saveDraftAction(ws, id, { subject, preheader, blocks, audience });
    dirty.current = false;
    setSaved(r.ok ? { at: r.at } : { err: r.code });
    return r.ok;
  }, [ws, id, subject, preheader, blocks, audience]);

  // 오른쪽 미리보기: 받는 사람이 보는 메일. {이름} 은 예시 이름으로 채운다
  const html = useMemo(() => renderMail({
    subject, preheader, blocks: cleanBlocks(blocks), name: T.sampleName, nameFallback: T.nameFallback, sender, brandName: sender.from_name || p.brandName,
    unsubUrl: "#", replyNote: T.replyNote, unsubLabel: T.unsubLabel, sentByLabel: p.hideBrand ? null : T.sentBy,
  }).html, [subject, preheader, blocks, sender, p.brandName, p.hideBrand, T]);

  const setBlock = (i: number, b: Block) => setBlocks((l) => l.map((x, j) => (j === i ? b : x)));
  const move = (i: number, d: -1 | 1) => setBlocks((l) => { const j = i + d; if (j < 0 || j >= l.length) return l; const n = [...l]; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const add = (b: Block) => setBlocks((l) => [...l, b]);
  const upload = async (i: number, file: File) => {
    const fd = new FormData(); fd.set("ws", ws); fd.set("file", file);
    const r = await fetch("/api/send/image", { method: "POST", body: fd });
    const j = (await r.json().catch(() => ({}))) as { url?: string };
    if (j.url) setBlock(i, { type: "image", url: j.url, alt: "" }); else say(T.imageFail);
  };
  const addImage = () => { const el = document.createElement("input"); el.type = "file"; el.accept = "image/png,image/jpeg,image/webp,image/gif"; el.onchange = async () => { const file = el.files?.[0]; if (!file) return; const n = blocks.length; add({ type: "image", url: "https://", alt: "" }); await upload(n, file); }; el.click(); };

  const checks = preflight(subject, cleanBlocks(blocks), sender);
  const audienceLabel = audience.mode === "contacts"
    ? (audience.tag_ids?.length ? f(T.audTags, { tags: audience.tag_ids.map((x) => p.tags.find((t) => t.id === x)?.name).filter(Boolean).join(", ") }) : T.audAll)
    : f(T.audList, { n: audience.emails?.length ?? 0 });

  useEffect(() => {
    if (dlg !== "audience" && dlg !== "send") return;
    let live = true;
    const h = setTimeout(async () => { const r = await previewAudienceAction(ws, audience); if (live) setCount(r); }, 250);
    return () => { live = false; clearTimeout(h); };
  }, [dlg, audience, ws]);

  const testSend = async () => {
    if (!(await flush())) return;
    const r = await testSendAction(ws, id, [p.accountEmail]);
    if (r.ok) { const m = f(T.testDone, { time: new Date(r.at).toLocaleString(p.locale === "ko" ? "ko-KR" : "en-US", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) }); setTestMsg(m); say(f(T.testSent, { to: p.accountEmail })); }
    else say(r.code === "disabled" ? T.errDisabled : T.errTest);
  };

  const savedText = saved && "at" in saved ? f(T.saved, { time: new Date(saved.at).toLocaleString(p.locale === "ko" ? "ko-KR" : "en-US", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) }) : saved ? T.saveFail : T.autoSave;

  return (
    <div className="sd-shell">
      <header className="sd-top">
        <Link href={`/${ws}`} className="sd-ib" aria-label={T.back} title={T.back}><LkIcon name="left" /></Link>
        <span className="sd-prod"><Icon name="send" /><span>{T.product}</span></span><span className="sd-vsep" />
        <span className="sd-muted" role="status">{savedText}</span>
        <span style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          <button type="button" className="sd-btn outline" onClick={testSend}>{T.test}</button>
          {p.canDeliver && <button type="button" className="sd-btn" onClick={async () => { if (await flush()) setDlg("send"); }}>{T.send}</button>}
        </span>
      </header>
      <div className="sd-compose">
        <section className="sd-edit" aria-label={T.editLabel}>
          <div className="sd-fld"><label htmlFor="sd-subject">{T.subject}</label>
            <input id="sd-subject" className="sd-input" value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} placeholder={T.subjectHint} /></div>
          <div className="sd-fld"><label htmlFor="sd-pre">{T.preheader}</label>
            <input id="sd-pre" className="sd-input" value={preheader} maxLength={200} onChange={(e) => setPreheader(e.target.value)} placeholder={T.preheaderHint} /></div>
          <div className="sd-meta">
            <div><span className="sd-k">{T.from}</span><span>{sender.from_name || p.brandName}</span>
              <button type="button" className="sd-link" onClick={() => setDlg("sender")}>{T.senderEdit}</button></div>
            <div><span className="sd-k">{T.to}</span><span>{audienceLabel}</span>
              <button type="button" className="sd-link" onClick={() => setDlg("audience")}>{T.pick}</button></div>
          </div>
          <div className="sd-blocks">
            {blocks.map((b, i) => (
              <div className="sd-block" key={i}>
                <div className="sd-bh"><span className="sd-chip">{T[`b.${b.type}`]}</span>
                  <span className="sd-bacts">
                    <button type="button" className="sd-ib" aria-label={T.up} onClick={() => move(i, -1)} disabled={i === 0}><LkIcon name="left" /></button>
                    <button type="button" className="sd-ib" aria-label={T.down} onClick={() => move(i, 1)} disabled={i === blocks.length - 1}><LkIcon name="right" /></button>
                    <button type="button" className="sd-ib" aria-label={T.remove} onClick={() => setBlocks((l) => l.filter((_, j) => j !== i))}><LkIcon name="trash" /></button>
                  </span></div>
                {b.type === "text" && <textarea className="sd-input sd-ta" rows={4} value={b.text} maxLength={8000} placeholder={T.textHint} onChange={(e) => setBlock(i, { type: "text", text: e.target.value })} />}
                {b.type === "heading" && <input className="sd-input" value={b.text} maxLength={200} placeholder={T.headingHint} onChange={(e) => setBlock(i, { type: "heading", text: e.target.value })} />}
                {b.type === "image" && (
                  <div className="sd-img">
                    {/^https?:\/\/[^\s]+\.[^\s]+/.test(b.url) && <img src={b.url} alt="" />}
                    <input className="sd-input" value={b.url} placeholder={T.imageUrl} onChange={(e) => setBlock(i, { type: "image", url: e.target.value, alt: b.alt })} />
                    <input className="sd-input" value={b.alt ?? ""} placeholder={T.imageAlt} maxLength={200} onChange={(e) => setBlock(i, { type: "image", url: b.url, alt: e.target.value })} />
                    <label className="sd-btn outline xs sd-up">{T.imageUpload}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => { const file = e.target.files?.[0]; if (file) void upload(i, file); }} /></label>
                  </div>
                )}
                {b.type === "button" && (
                  <div className="sd-btnrow">
                    <input className="sd-input" value={b.label} maxLength={60} placeholder={T.buttonLabel} onChange={(e) => setBlock(i, { type: "button", label: e.target.value, url: b.url })} />
                    <input className="sd-input" value={b.url} placeholder={T.buttonUrl} onChange={(e) => setBlock(i, { type: "button", label: b.label, url: e.target.value })} />
                    {p.linkOn && b.url && <small className="sd-muted">{T.linkNote}</small>}
                  </div>
                )}
                {b.type === "divider" && <hr className="sd-hr" />}
              </div>
            ))}
            <div className="sd-add" role="group" aria-label={T.addLabel}>
              <button type="button" className="sd-btn outline xs" onClick={() => add({ type: "text", text: "" })}><LkIcon name="plus" />{T["b.text"]}</button>
              <button type="button" className="sd-btn outline xs" onClick={() => add({ type: "heading", text: "" })}><LkIcon name="plus" />{T["b.heading"]}</button>
              <button type="button" className="sd-btn outline xs" onClick={addImage}><LkIcon name="plus" />{T["b.image"]}</button>
              <button type="button" className="sd-btn outline xs" onClick={() => add({ type: "button", label: "", url: "" })}><LkIcon name="plus" />{T["b.button"]}</button>
              <button type="button" className="sd-btn outline xs" onClick={() => add({ type: "divider" })}><LkIcon name="plus" />{T["b.divider"]}</button>
            </div>
          </div>
        </section>
        <aside className="sd-prev" aria-label={T.previewLabel}>
          <div className="sd-ph"><b>{T.previewTitle}</b>
            <span className="sd-seg2" role="group">
              <button type="button" aria-pressed={view === "mobile"} onClick={() => setView("mobile")}>{T.mobile}</button>
              <button type="button" aria-pressed={view === "desktop"} onClick={() => setView("desktop")}>{T.desktop}</button>
            </span></div>
          <div className={`sd-frame ${view}`}><iframe title={T.previewTitle} sandbox="" srcDoc={html} /></div>
        </aside>
      </div>
      {toast && <div className="sd-toast" role="status"><LkIcon name="check" />{toast}</div>}

      {dlg === "audience" && (
        <AudienceDialog ws={ws} T={T} tags={p.tags} audience={audience} count={count} onClose={() => setDlg(null)}
          onApply={(a) => { setAudience(a); setDlg(null); }} />
      )}
      {dlg === "sender" && (
        <SenderDialog T={T} sender={sender} onClose={() => setDlg(null)} onSave={async (s) => { const r = await saveSenderAction(ws, s); if (r.ok && r.sender) { setSender(r.sender); setDlg(null); } }} />
      )}
      {dlg === "send" && (
        <SendDialog T={T} audienceLabel={audienceLabel} count={count} checks={checks} testMsg={testMsg} locale={p.locale}
          onPickAudience={() => setDlg("audience")} onClose={() => setDlg(null)}
          onConfirm={async (at) => {
            const r = await confirmSendAction(ws, id, at);
            if (r.ok) { router.push(`/${ws}/s/${id}`); router.refresh(); return null; }
            return r.code === "check" ? T.errCheck : T[`err.${r.code}`] ?? T.errFail;
          }} />
      )}
    </div>
  );
}

function Modal({ title, onClose, children, foot, wide }: { title: string; onClose: () => void; children: React.ReactNode; foot: React.ReactNode; wide?: boolean }) {
  useEffect(() => { const on = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", on); return () => window.removeEventListener("keydown", on); }, [onClose]);
  return (
    <>
      <div className="sd-scrim" onClick={onClose} />
      <div className="sd-modal" role="dialog" aria-modal="true" aria-label={title} style={wide ? { width: 720 } : undefined}>
        <div className="sd-mh"><h2>{title}</h2><button type="button" className="sd-ib" aria-label="x" onClick={onClose}><LkIcon name="x" /></button></div>
        <div className="sd-mb">{children}</div>
        <div className="sd-mf">{foot}</div>
      </div>
    </>
  );
}

function AudienceDialog({ ws, T, tags, audience, count, onClose, onApply }: { ws: string; T: Record<string, string>; tags: { id: string; name: string }[]; audience: Audience; count: AudiencePreview | null; onClose: () => void; onApply: (a: Audience) => void }) {
  const [a, setA] = useState<Audience>(audience);
  const [text, setText] = useState((audience.mode === "manual" ? audience.emails ?? [] : []).map((e) => (e.name ? `${e.email}, ${e.name}` : e.email)).join("\n"));
  const [fileInfo, setFileInfo] = useState<string | null>(audience.mode === "file" ? f(T.fileCount, { n: audience.emails?.length ?? 0 }) : null);
  const [cur, setCur] = useState<AudiencePreview | null>(count);
  const mode = a.mode ?? "contacts";
  // 이 창의 숫자는 이 창에서 고른 조건으로 센다(바깥 미리보기와 따로)
  useEffect(() => {
    let live = true;
    const h = setTimeout(async () => { const r = await previewAudienceAction(ws, a); if (live) setCur(r); }, 250);
    return () => { live = false; clearTimeout(h); };
  }, [a, ws]);
  const ok = cur && cur.ok ? cur : null;
  const pickMode = (m: "contacts" | "file" | "manual") => setA(m === "contacts" ? { mode: m, tag_ids: a.tag_ids ?? [], has_email: a.has_email !== false } : { mode: m, emails: a.emails ?? [] });
  return (
    <Modal wide title={T.pickTitle} onClose={onClose} foot={<>
      <button type="button" className="sd-btn outline" onClick={onClose}>{T.cancel}</button>
      <button type="button" className="sd-btn" disabled={!ok || ok.total === 0} onClick={() => onApply(a)}>{ok ? f(T.decide, { n: ok.total }) : T.decide0}</button></>}>
      <div className="sd-seg2 sd-tabs3" role="tablist">
        {(["contacts", "file", "manual"] as const).map((m) => <button key={m} type="button" role="tab" aria-selected={mode === m} aria-pressed={mode === m} onClick={() => pickMode(m)}>{T[`pick.${m}`]}</button>)}
      </div>
      {mode === "contacts" && (
        <div className="sd-fld"><span className="lb">{T.cond}</span>
          <div className="sd-sug">
            {tags.map((tg) => { const on = a.tag_ids?.includes(tg.id); return <button type="button" key={tg.id} className={on ? "on" : ""} aria-pressed={!!on}
              onClick={() => setA({ ...a, tag_ids: on ? a.tag_ids?.filter((x) => x !== tg.id) : [...(a.tag_ids ?? []), tg.id] })}>{T.tag} {tg.name}{on ? " ×" : ""}</button>; })}
            <button type="button" className={a.has_email !== false ? "on" : ""} aria-pressed={a.has_email !== false} onClick={() => setA({ ...a, has_email: a.has_email === false })}>{T.hasEmail}{a.has_email !== false ? " ×" : ""}</button>
          </div>
          {!tags.length && <small className="sd-muted">{T.noTags}</small>}
        </div>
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
      <dl className="sd-tally">
        <div><dt>{mode === "contacts" ? T.matched : T.listed}</dt><dd>{ok ? ok.matched.toLocaleString() : "-"}</dd></div>
        <div><dt>{T.offLabel}<small>{T.offSub}</small></dt><dd>{ok ? `-${ok.off}` : "-"}</dd></div>
        <div><dt>{T.bounceLabel}</dt><dd>{ok ? `-${ok.bounced}` : "-"}</dd></div>
        <div className="sum"><dt>{T.recipients}</dt><dd>{ok ? ok.total.toLocaleString() : "-"}</dd></div>
      </dl>
    </Modal>
  );
}

function SenderDialog({ T, sender, onClose, onSave }: { T: Record<string, string>; sender: Sender; onClose: () => void; onSave: (s: Sender) => Promise<void> }) {
  const [s, setS] = useState<Sender>(sender);
  const set = (k: keyof Sender) => (e: React.ChangeEvent<HTMLInputElement>) => setS({ ...s, [k]: e.target.value });
  return (
    <Modal title={T.senderTitle} onClose={onClose} foot={<><button type="button" className="sd-btn outline" onClick={onClose}>{T.cancel}</button><button type="button" className="sd-btn" onClick={() => onSave(s)}>{T.save}</button></>}>
      <p className="sd-muted">{T.senderNote}</p>
      <div className="sd-fld"><label>{T.senderName}</label><input className="sd-input" value={s.from_name ?? ""} maxLength={60} onChange={set("from_name")} /></div>
      <div className="sd-fld"><label>{T.senderCompany}</label><input className="sd-input" value={s.company ?? ""} maxLength={100} onChange={set("company")} /></div>
      <div className="sd-fld"><label>{T.senderAddress}</label><input className="sd-input" value={s.address ?? ""} maxLength={200} onChange={set("address")} /></div>
      <div className="sd-fld"><label>{T.senderContact}</label><input className="sd-input" value={s.contact ?? ""} maxLength={100} onChange={set("contact")} /></div>
      <div className="sd-fld"><label>{T.senderReply}</label><input className="sd-input" type="email" value={s.reply_to ?? ""} maxLength={120} onChange={set("reply_to")} /></div>
    </Modal>
  );
}

function SendDialog({ T, audienceLabel, count, checks, testMsg, locale, onPickAudience, onClose, onConfirm }: {
  T: Record<string, string>; audienceLabel: string; count: AudiencePreview | null; checks: string[]; testMsg: string | null; locale: "ko" | "en";
  onPickAudience: () => void; onClose: () => void; onConfirm: (at: string | null) => Promise<string | null>;
}) {
  const [mode, setMode] = useState<"now" | "later">("now");
  const [when, setWhen] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ok = count && count.ok ? count : null;
  const at = mode === "later" && when ? new Date(when).toISOString() : null;
  const bad = (mode === "later" && (!when || Date.parse(when) < Date.now())) || checks.length > 0 || !ok || ok.total === 0;
  const label = mode === "now" ? T.sendNow : when ? f(T.sendAt, { time: new Date(when).toLocaleString(locale === "ko" ? "ko-KR" : "en-US", { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) }) : T.sendLater;
  return (
    <Modal title={T.sendTitle} onClose={onClose} foot={<>
      <button type="button" className="sd-btn outline" onClick={onClose}>{T.cancel}</button>
      <button type="button" className="sd-btn" disabled={bad || busy} onClick={async () => { setBusy(true); setErr(await onConfirm(at)); setBusy(false); }}>{label}</button></>}>
      <div className="sd-fld"><span className="lb">{T.to}</span>
        <div className="sd-sumrow"><span>{audienceLabel}{ok ? ` · ${f(T.people, { n: ok.total })}` : ""}</span><button type="button" className="sd-link" onClick={onPickAudience}>{T.changePick}</button></div>
        {ok && (ok.off > 0 || ok.bounced > 0) && <small className="sd-muted">{f(T.excluded, { off: ok.off, bounced: ok.bounced })}</small>}
        <small className="sd-muted">{T.excludeNote}</small></div>
      <div className="sd-fld"><span className="lb">{T.when}</span>
        <label className="sd-radio"><input type="radio" name="when" checked={mode === "now"} onChange={() => setMode("now")} />{T.now}</label>
        <label className="sd-radio"><input type="radio" name="when" checked={mode === "later"} onChange={() => setMode("later")} />{T.later}</label>
        {mode === "later" && <input className="sd-input" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label={T.later} />}</div>
      <ul className="sd-checks">
        <li className="ok"><LkIcon name="check" />{T.checkUnsub}</li>
        <li className={checks.includes("sender") ? "no" : "ok"}><LkIcon name={checks.includes("sender") ? "alert" : "check"} />{checks.includes("sender") ? T.checkSenderMissing : T.checkSender}</li>
        {checks.includes("subject") && <li className="no"><LkIcon name="alert" />{T.checkSubject}</li>}
        {checks.includes("body") && <li className="no"><LkIcon name="alert" />{T.checkBody}</li>}
        {testMsg ? <li className="ok"><LkIcon name="check" />{testMsg}</li> : <li><LkIcon name="info" />{T.checkTest}</li>}
      </ul>
      {err && <div className="sd-ferr" role="alert"><LkIcon name="alert" />{err}</div>}
    </Modal>
  );
}
