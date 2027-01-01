"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import LkIcon from "@/app/link/LkIcon";
import Icon from "@/components/console/Icon";
import { cleanBlocks, fillVarsText, mailChecks, preflight, renderMail, stripAd, withPurpose, type Block, type Sender } from "@/lib/send-blocks";
import { blockTexts, gaps, toVars, varOpts, type Person } from "@/lib/send-compose-vars";
import type { Audience } from "@/lib/send-data";
import BlockEditor, { withIds, type EBlock } from "./BlockEditor";
import SitePick, { type SitePickItem } from "@/components/console/SitePick";
import AudiencePicker from "./AudiencePicker";
import CreditCost from "@/components/CreditCost";
import TestSend, { type TestMember } from "./TestSend";
import { Banners, Stepper } from "./Vars";
import { confirmSendAction, previewAudienceAction, recipientVarsAction, saveDraftAction, saveSenderAction, saveTemplateAction, type AudiencePreview } from "./actions";

// 메일 작성(시안 NewsCompose), 받는 사람 고르기(NewsImport), 보내기(NewsSend). 한 화면에서 창으로 이어진다.
// 문구는 서버가 사전에서 골라 T 로 넘긴다. 자동 저장은 고친 뒤 0.8초에 한 번이다.
// 오른쪽 미리보기, HTML 보기, 실제 발송 HTML 은 모두 renderMail 한 곳에서 나온다.
type Props = {
  ws: string; id: string; subject: string; preheader: string; purpose: "general" | "ad" | null; adLocked: boolean; blocks: Block[]; audience: Audience;
  senders: (SitePickItem & { widgetId: string | null; on: boolean; own: Sender | null })[]; widgetId: string | null; sender: Sender; brandName: string; hideBrand: boolean; linkOn: boolean; canDeliver: boolean; members: TestMember[]; meId: string; mailRate?: number; credits?: number | null;
  T: Record<string, string>; locale: "ko" | "en"; sites: SitePickItem[];
  tpl?: { id: string; name: string } | null; // 이 메일을 연 템플릿
};
const f = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));
const PREVIEW_H = 760;
export default function Composer(p: Props) {
  const { T, ws, id } = p;
  const router = useRouter();
  const [subject, setSubject] = useState(p.subject);
  const [preheader, setPreheader] = useState(p.preheader);
  const [purpose, setPurpose] = useState(p.purpose);
  const [blocks, setBlocks] = useState<EBlock[]>(() => withIds(p.blocks.length ? p.blocks : [{ type: "p", runs: [] }]));
  const [audience, setAudience] = useState<Audience>(p.audience);
  const [common, setSender] = useState<Sender>(p.sender); // 워크스페이스 공통 값
  const [fromKey, setFromKey] = useState((p.senders.find((x) => x.on) ?? p.senders[0])?.key ?? "");
  const [widgetId, setWidgetId] = useState(p.widgetId);
  const fromItem = p.senders.find((x) => x.key === fromKey) ?? p.senders[0];
  const own = fromItem?.own ?? null; // 고른 보내는 사람의 실제 발송 값. 보내는 사람이 없는 워크스페이스는 null
  const sender = own ?? common;
  const fromName = (own ? own.from_name : fromItem?.name || common.from_name) || p.brandName;
  const pickFrom = (key: string) => { setFromKey(key); setWidgetId(p.senders.find((x) => x.key === key)?.widgetId ?? null); };
  const [saved, setSaved] = useState<{ at: string } | { err: string } | null>(null);
  const [view, setView] = useState<"mobile" | "desktop" | "html">("mobile");
  const [dlg, setDlg] = useState<null | "send" | "sender" | "tpl" | "test">(null);
  const [pick, setPick] = useState(false); // 받는 사람 고르기는 보내기 창을 닫지 않고 그 위에 한 겹 더 연다
  const fmtTime = (iso: string) => new Date(iso).toLocaleString(p.locale === "ko" ? "ko-KR" : "en-US", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const [tpl, setTpl] = useState(p.tpl ?? null);
  const [toast, setToast] = useState<string | null>(null);
  const dirty = useRef(false);
  const first = useRef(true);
  const wrap = useRef<HTMLDivElement>(null);
  const [avail, setAvail] = useState(412);
  const [rv, setRv] = useState<{ people: Person[]; total: number; fieldNames: string[] }>({ people: [], total: 0, fieldNames: [] });
  const [who, setWho] = useState(0);

  const say = (m: string) => { setToast(m); setTimeout(() => setToast(null), 3200); };

  // 자동 저장
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    dirty.current = true;
    const h = setTimeout(async () => {
      const r = await saveDraftAction(ws, id, { subject, preheader, purpose, blocks, audience, widget_id: widgetId });
      dirty.current = false;
      setSaved(r.ok ? { at: r.at } : { err: r.code });
    }, 800);
    return () => clearTimeout(h);
  }, [subject, preheader, purpose, blocks, audience, widgetId, ws, id]);
  useEffect(() => {
    const on = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault(); };
    window.addEventListener("beforeunload", on);
    return () => window.removeEventListener("beforeunload", on);
  }, []);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAvail(el.clientWidth));
    ro.observe(el); setAvail(el.clientWidth);
    return () => ro.disconnect();
  }, [view]);

  // 받는 사람별 미리보기(시안 NewsComposeVars): 고른 받는 사람의 이름, 이메일, 추가 필드를 불러온다
  useEffect(() => {
    if (!audience.mode) { setRv({ people: [], total: 0, fieldNames: [] }); return; }
    let live = true;
    const h = setTimeout(async () => { const r = await recipientVarsAction(ws, audience); if (live && r.ok) { setRv({ people: r.people, total: r.total, fieldNames: r.fieldNames }); setWho(0); } }, 300);
    return () => { live = false; clearTimeout(h); };
  }, [ws, audience]);

  const flush = useCallback(async () => {
    const r = await saveDraftAction(ws, id, { subject, preheader, purpose, blocks, audience, widget_id: widgetId });
    dirty.current = false;
    setSaved(r.ok ? { at: r.at } : { err: r.code });
    return r.ok;
  }, [ws, id, subject, preheader, purpose, blocks, audience, widgetId]);

  // 오른쪽 미리보기: 받는 사람이 보는 메일. 받는 사람을 고르기 전에는 {이름} 을 예시 이름으로 채운다
  const clean = useMemo(() => cleanBlocks(blocks), [blocks]);
  const cur = rv.people[Math.min(who, rv.people.length - 1)];
  const vars = cur ? toVars(cur) : { name: T.sampleName };
  const g = useMemo(() => gaps([subject, preheader, ...blockTexts(clean)], rv.people, T), [subject, preheader, clean, rv.people, T]);
  const opts = useMemo(() => varOpts(rv.people, rv.fieldNames, T), [rv, T]);
  const html = useMemo(() => renderMail({
    subject: withPurpose(subject, purpose), preheader, blocks: clean, name: cur ? cur.name : T.sampleName, vars: cur ? toVars(cur) : undefined, nameFallback: T.nameFallback, sender, brandName: fromName,
    unsubUrl: "#", replyNote: T.replyNote, unsubLabel: T.unsubLabel, sentByLabel: p.hideBrand ? null : T.sentBy,
    ad: purpose === "ad" ? { prefix: T.adPrefix, consent: T.adConsent, pre: T.adPre, tail: T.adTail } : undefined,
  }).html, [subject, preheader, purpose, clean, cur, sender, fromName, p.brandName, p.hideBrand, T]);
  const [shown, setShown] = useState(html);
  useEffect(() => { const t = setTimeout(() => setShown(html), 300); return () => clearTimeout(t); }, [html]);
  const lint = useMemo(() => mailChecks(html, clean, subject), [html, clean, subject]);

  const upload = useCallback(async (file: File) => {
    const fd = new FormData(); fd.set("ws", ws); fd.set("file", file);
    const r = await fetch("/api/send/image", { method: "POST", body: fd });
    const j = (await r.json().catch(() => ({}))) as { url?: string };
    if (!j.url) say(T.imageFail);
    return j.url ?? null;
  }, [ws, T.imageFail]);

  const checks = preflight(subject, clean, sender);
  const audienceLabel = audience.mode === "contacts"
    ? audience.pick ? f(T.audPick, { n: audience.pick.length }) : (Object.keys(audience.cond ?? {}).length ? f(T.audCond, { n: Object.keys(audience.cond ?? {}).length }) : T.audAll) + ((audience.out?.length ?? 0) + (audience.add?.length ?? 0) ? f(T.audTouched, { n: (audience.out?.length ?? 0) + (audience.add?.length ?? 0) }) : "")
    : f(T.audList, { n: audience.emails?.length ?? 0 });

  const savedText = saved && "at" in saved ? f(T.saved, { time: fmtTime(saved.at) }) : saved ? T.saveFail : T.autoSave;
  const W = view === "desktop" ? 640 : 375, scale = Math.min(1, avail / W);
  const mark = (c: { ok: boolean }) => (c.ok ? "\u2713" : "!");

  return (
    <div className="sd-shell">
      <header className="sd-top">
        <span className="sd-prod"><Icon name="send" /><span>{T.product}</span></span><span className="sd-vsep" />
        <span className="sd-muted">{p.brandName}</span>
        <nav className="sd-ttabs" aria-label={T.navLabel}><Link href={`/console/${ws}`} aria-current="page">{T.navList}</Link><Link href={`/console/${ws}/templates`}>{T.navTpl}</Link></nav>
        <span className="sd-muted" role="status" style={{ marginLeft: "auto" }}>{savedText}</span>
        <button type="button" className="sd-btn outline xs" aria-expanded={dlg === "tpl"} onClick={() => setDlg("tpl")}>{T.tplSave}</button>
        <TestSend T={T} ws={ws} id={id} members={p.members} meId={p.meId} open={dlg === "test"} onOpen={() => setDlg("test")} onClose={() => setDlg((d) => (d === "test" ? null : d))} beforeSend={flush} onSent={say} />
        {p.canDeliver && <button type="button" className="sd-btn xs" disabled={!purpose} title={purpose ? undefined : T["kind.sendLocked"]} onClick={async () => { if (await flush()) setDlg("send"); }}>{T.send}</button>}
      </header>
      <div className="sd-compose">
        <section className="sd-edit" aria-label={T.editLabel}>
          <Link href={`/console/${ws}`} className="sd-back"><LkIcon name="left" />{T.product}</Link>
          <div className="sd-fld"><span className="lb">{T["kind.label"]}{!purpose && <> <span className="sd-need">{T["kind.need"]}</span></>}</span>
            <div className="sd-kind" role="radiogroup" aria-label={T["kind.label"]}>
              {(["general", "ad"] as const).map((k) => {
                const lock = k === "ad" && p.adLocked;
                return <label key={k} className={`sd-ko${purpose === k ? " on" : ""}${lock ? " off" : ""}`} title={lock ? T["kind.adLocked"] : undefined}>
                  <input type="radio" name="kind" checked={purpose === k} disabled={lock} onChange={() => setPurpose(k)} />
                  <span><b>{T[`kind.${k}`]}</b><span>{T[`kind.${k}D`]}</span></span></label>;
              })}
            </div>
            {p.adLocked && <div className="sd-note ok" role="note"><span>{T["kind.adLockedD"]}</span><a className="sd-btn outline xs" href={`/console/${ws}/settings/integrations`}>{T["kind.adLockedGo"]}</a></div>}
            {!purpose && <div className="sd-banner info" role="status"><LkIcon name="info" /><div><b>{T["kind.banner"]}</b>{T["kind.bannerD"]}</div></div>}
          </div>
          <div className="sd-subj">{purpose === "ad" && <span className="sd-adtag" title={T["kind.tagNote"]}><Icon name="lock" />(광고)</span>}
            <input className="sd-tline" value={subject} maxLength={200} aria-label={T.subject} placeholder={T.subjectHint} onChange={(e) => setSubject(purpose === "ad" ? stripAd(e.target.value) : e.target.value)} /></div>
          {purpose === "ad" && <small className="sd-hint">{T["kind.tagNote"]}</small>}
          <div className="sd-meta2">
            <span>{T.preheader}</span><input className="sd-input sm" value={preheader} maxLength={200} aria-label={T.preheader} placeholder={T.preheaderHint} onChange={(e) => setPreheader(e.target.value)} />
            <span>{T.from}</span>
            <div className="sd-fromsel">{fromItem ? <SitePick locale={p.locale} kind="sender" variant="field" current={fromItem} items={p.senders} onPick={pickFrom} footHref={`/console/${ws}/settings/app/send/sender`} /> : <span>{fromName}</span>}{own ? <Link className="sd-link" href={`/console/${ws}/settings/app/send/sender`}>{T.senderEdit}</Link> : <button type="button" className="sd-link" onClick={() => setDlg("sender")}>{T.senderEdit}</button>}</div>
          </div>
          <hr className="sd-hr" />
          <BlockEditor blocks={blocks} setBlocks={(fn) => setBlocks(fn)} T={T} upload={upload} wsBtn={sender.btn_color} varOpts={opts} />
        </section>
        <aside className="sd-prev" aria-label={T.previewLabel}>
          <div className="sd-ph"><span>{T.previewTitle}</span>
            <span className="sd-phc">
              {rv.people.length > 0 ? <Stepper people={rv.people} i={Math.min(who, rv.people.length - 1)} setI={setWho} T={T} /> : <small className="sd-muted">{T.vNoWho}</small>}
              <span className="sd-seg2" role="group" aria-label={T.previewLabel}>
                {(["mobile", "desktop", "html"] as const).map((v) => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{T[v]}</button>)}
              </span></span></div>
          <div className="sd-inbox" aria-label={T.inboxLabel}>
            <div className="r1"><b>{fromName}</b><span>{new Date().toLocaleTimeString(p.locale === "ko" ? "ko-KR" : "en-US", { hour: "numeric", minute: "2-digit" })}</span></div>
            <div className="r2">{fillVarsText(withPurpose(subject, purpose), vars, T.nameFallback) || T.noSubject}</div><div className="r3">{fillVarsText(preheader, vars, T.nameFallback)}</div>
          </div>
          {view !== "html" ? (
            <div ref={wrap} className="sd-mwrap" style={{ height: Math.ceil(PREVIEW_H * scale) }}>
              <div className="sd-frame" style={{ width: W, height: PREVIEW_H, transform: `scale(${scale})`, transformOrigin: "top center" }}>
                <iframe title={T.previewTitle} sandbox="" srcDoc={shown} />
              </div>
            </div>
          ) : <pre className="sd-code">{shown}</pre>}
          <Banners warn={g.warn} drop={g.drop} T={T} />
          {g.drop.length > 1 && <small className="sd-muted">{f(T.vDgAll, { n: g.excluded })}</small>}
          {rv.total > rv.people.length && (g.warn.length > 0 || g.drop.length > 0) && <small className="sd-muted">{f(T.vSample, { n: rv.people.length })}</small>}
          <div className="sd-lint" aria-live="polite"><b>{T["lint.title"]}</b>
            {lint.map((c) => <span key={c.code} className={c.ok ? "ok" : "wn"}>{mark(c)} {f(T[`lint.${c.code}`], { kb: c.kb ?? 0 })}</span>)}
          </div>
        </aside>
      </div>
      {toast && <div className="sd-toast" role="status"><LkIcon name="check" />{toast}</div>}

      {dlg === "tpl" && (
        <TemplateDialog T={T} ws={ws} locale={p.locale} tpl={tpl} sites={p.sites} purposeLabel={purpose === "ad" ? `(${T["kind.ad"]})` : ""} initialName={subject.trim().slice(0, 80)} onClose={() => setDlg(null)}
          onSave={async (mode, name, site) => {
            const r = await saveTemplateAction(ws, { mode, tplId: tpl?.id, name, subject, blocks: clean, purpose, site_key: site || null });
            if (!r.ok) return T.tplFail;
            setTpl({ id: r.id, name: r.name }); setDlg(null); say(T.tplDone); return null;
          }} />
      )}
      {dlg === "sender" && (
        <SenderDialog T={T} sender={common} onClose={() => setDlg(null)} onSave={async (s) => { const r = await saveSenderAction(ws, s); if (r.ok && r.sender) { setSender(r.sender); setDlg(null); } }} />
      )}
      {dlg === "send" && (
        <SendDialog T={T} ws={ws} id={id} audience={audience} purpose={purpose} brandName={sender.from_name || p.brandName} adLocked={p.adLocked} audienceLabel={audienceLabel} checks={checks} locale={p.locale} mailRate={p.mailRate} credits={p.credits}
          onToAd={() => { setPurpose("ad"); setDlg(null); }}
          onPickAudience={() => setPick(true)} onClose={() => { if (!pick) setDlg(null); }}
          onConfirm={async (at, opts) => {
            const r = await confirmSendAction(ws, id, at, opts);
            if (r.ok) { router.push(`/console/${ws}/s/${id}`); router.refresh(); return null; }
            return r.code === "check" ? T.errCheck : T[`err.${r.code}`] ?? T.errFail;
          }} />
      )}
      {pick && <AudiencePicker ws={ws} T={T} audience={audience} onClose={() => setPick(false)} onApply={(a) => { setAudience(a); setPick(false); }} />}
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

// 템플릿으로 저장(시안 NewsComposeSaveTemplate): 연 템플릿이 있으면 고치기와 새로 저장 중에서 고른다. 받는 사람, 보낼 때, 받는 사람 파일은 저장하지 않는다
function TemplateDialog({ T, ws, locale, tpl, sites, purposeLabel, initialName, onClose, onSave }: { T: Record<string, string>; ws: string; locale: "ko" | "en"; tpl: { id: string; name: string } | null; sites: SitePickItem[]; purposeLabel: string; initialName: string; onClose: () => void; onSave: (mode: "new" | "update", name: string, site: string) => Promise<string | null> }) {
  const [site, setSite] = useState("");
  const [mode, setMode] = useState<"new" | "update">(tpl ? "update" : "new");
  const [name, setName] = useState(tpl ? tpl.name : initialName);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pick = (m: "new" | "update") => { setMode(m); if (m === "update" && tpl) setName(tpl.name); };
  return (
    <Modal title={T.tplTitle} onClose={onClose} foot={<>
      {err && <div className="sd-ferr" role="alert"><LkIcon name="alert" />{err}</div>}
      <button type="button" className="sd-btn ghost" onClick={onClose}>{T.cancel}</button>
      <button type="button" className="sd-btn" disabled={busy || !name.trim()} onClick={async () => { setBusy(true); setErr(await onSave(mode, name, site)); setBusy(false); }}>{T.save}</button></>}>
      {tpl && (
        <div className="sd-kind" role="radiogroup" aria-label={T.tplTitle}>
          <label className={`sd-ko${mode === "update" ? " on" : ""}`}><input type="radio" name="sv" checked={mode === "update"} onChange={() => pick("update")} /><span><b>{f(T.tplUpdate, { name: tpl.name })}</b><span>{T.tplUpdateSub}</span></span></label>
          <label className={`sd-ko${mode === "new" ? " on" : ""}`}><input type="radio" name="sv" checked={mode === "new"} onChange={() => pick("new")} /><span><b>{T.tplNew}</b><span>{T.tplNewSub}</span></span></label>
        </div>
      )}
      <label className="sd-fld"><span className="lb">{T.tplName}</span><input className="sd-input" value={name} maxLength={80} readOnly={mode === "update"} onChange={(e) => setName(e.target.value)} /></label>
      <div className="sd-fld"><span className="lb">{T.tplSite}</span>
        <SitePick locale={locale} variant="field" current={sites.find((x) => x.key === site) ?? "all"} items={sites} onPick={setSite} all={{ href: "#", onPick: () => setSite("") }} footHref={`/console/${ws}/settings/sites/new`} /></div>
      <div className="sd-math">
        <div><span>{T.tplKeeps}</span><span>{T.tplKeepsV.replace("{kind}", purposeLabel)}</span></div>
        <div><span>{T.tplDrops}</span><span>{T.tplDropsV}</span></div>
      </div>
      <p className="sd-hint tiny">{T.tplFileNote}</p>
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

function SendDialog({ T, ws, id, audience, purpose, brandName, adLocked, audienceLabel, checks, locale, mailRate, credits, onPickAudience, onToAd, onClose, onConfirm }: {
  T: Record<string, string>; ws: string; id: string; audience: Audience; purpose: "general" | "ad" | null; brandName: string; adLocked: boolean; audienceLabel: string; checks: string[]; locale: "ko" | "en"; mailRate?: number; credits?: number | null;
  onPickAudience: () => void; onToAd: () => void; onClose: () => void; onConfirm: (at: string | null, opts: { night: "defer" | "drop"; adAck: boolean }) => Promise<string | null>;
}) {
  const [mode, setMode] = useState<"now" | "later">("now");
  const [when, setWhen] = useState("");
  const [night, setNight] = useState<"defer" | "drop">("drop");
  const [ack, setAck] = useState(false);
  const [count, setCount] = useState<AudiencePreview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const none = !audience.mode;
  const ok = !none && count && count.ok ? count : null;
  const at = mode === "later" && when ? new Date(when).toISOString() : null;
  const isAd = purpose === "ad";
  useEffect(() => {
    if (none || (mode === "later" && !when)) return;
    let live = true;
    const h = setTimeout(async () => { const r = await previewAudienceAction(ws, audience, id, at, night); if (live) setCount(r); }, 250);
    return () => { live = false; clearTimeout(h); };
  }, [ws, id, audience, at, night, mode, when, none]);
  const over = !!ok && ok.limit !== null && ok.used + ok.total > ok.limit;
  // 크레딧 사전 차단과 같은 계산(서버는 DB 의 credit_short 가 판정한다). credits 가 null 이면 한도 없는 플랜이다
  const need = ok && mailRate != null ? ok.total * mailRate : 0;
  const short = credits != null && ok ? Math.max(0, need - credits) : 0;
  const bad = short > 0 || (mode === "later" && (!when || Date.parse(when) < Date.now())) || none || checks.length > 0 || !ok || ok.total === 0 || over || (isAd && !!ok?.firstAd && !ack);
  const timeOf = (iso: string) => new Date(iso).toLocaleString(locale === "ko" ? "ko-KR" : "en-US", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const label = none ? T.sendPick : mode === "now" ? (ok ? f(T.sendTo, { n: ok.total }) : T.sendNow) : when ? f(T.sendAt, { time: new Date(when).toLocaleString(locale === "ko" ? "ko-KR" : "en-US", { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) }) : T.sendLater;
  const n = (v: number) => f(T.sumPeople, { n: v.toLocaleString() });
  const row = (k: string, v: number, name: string) => v > 0 ? <div key={k} className="minus"><span>{name}</span><span className="num">−{v.toLocaleString()}</span></div> : null;
  const errs = ["sender", "subject", "body", "image", "alt", "button"].filter((k) => checks.includes(k));
  const errText: Record<string, string> = { sender: T.checkSenderMissing, subject: T.checkSubject, body: T.checkBody, image: T.checkImage, alt: T.checkAlt, button: T.checkButton };
  return (
    <Modal title={isAd ? T.sendTitleAd : purpose === "general" ? T.sendTitleGeneral : T.sendTitle} onClose={onClose} foot={<>
      {short > 0 ? <span className="sd-tiny" style={{ marginRight: "auto" }}>{T.creditFoot}</span> : isAd && <span className="sd-tiny">{T.footAdNote}</span>}
      <button type="button" className="sd-btn ghost" onClick={onClose}>{T.cancel}</button>
      <button type="button" className="sd-btn" disabled={bad || busy} onClick={async () => { setBusy(true); setErr(await onConfirm(at, { night, adAck: ack })); setBusy(false); }}>{label}{!none && ok && mailRate != null && <CreditCost n={ok.total * mailRate} tone="dark" locale={locale} />}</button></>}>
      <div className="sd-fld"><span className="lb" style={{ display: "flex", justifyContent: "space-between" }}><span>{T.to}</span>{!none && <button type="button" className="sd-link" onClick={onPickAudience}>{T.rcptChange}</button>}</span>
        {none ? <div className="sd-rnone"><span>{T.rcptNone}</span><button type="button" className="sd-btn outline xs" onClick={onPickAudience}>{T.rcptPick}</button></div> :
        <div className="sd-math">
          <div><span>{audienceLabel}</span><span className="num">{ok ? n(ok.matched) : ""}</span></div>
          {ok && <>
            {isAd ? row("m", ok.marketing, T.sumMarketing) : null}
            {row("o", ok.off, isAd ? T.sumOff : T.sumOffAll)}
            {row("b", ok.bounced, T.sumBounced)}
            {!isAd ? row("c", ok.consent, T.sumConsent) : null}
            {row("v", ok.vars, T.sumVars)}
            {isAd && night === "drop" ? row("n", ok.night, T.sumNight) : null}
            <div className="sum"><span>{T.sumTotal}</span><span className="num">{n(ok.total)}</span></div></>}
        </div>}
        {isAd && <small className="sd-muted">{T.sumNoteA}<button type="button" className="sd-link" onClick={onPickAudience}>{T.sumNoteLink}</button>{T.sumNoteB}</small>}</div>
      {errs.length > 0 && <div className="sd-banner dg" role="alert"><LkIcon name="alert" /><div>{errs.map((k) => <div key={k}>{errText[k]}</div>)}</div></div>}
      {over && ok && ok.limit !== null && <div className="sd-banner dg" role="alert"><LkIcon name="alert" /><div><b>{T.limitTitle}</b>{f(T.limitOver, { n: ok.total, limit: ok.limit })}</div></div>}
      {!none && !isAd && ok?.consentAsk && <div className="sd-banner dg"><LkIcon name="alert" /><div><b>{T.askTitle}</b>{f(T.askBody, { n: ok.consent })}</div><div className="ba"><button type="button" className="sd-btn outline xs" onClick={onClose}>{T.fixBody}</button></div></div>}
      {!isAd && ok?.promo && <div className="sd-banner warn"><LkIcon name="alert" /><div><b>{T.promoTitle}</b>{f(T.promoBody, { word: ok.promo })}</div>{!adLocked && <div className="ba"><button type="button" className="sd-btn outline xs" onClick={onToAd}>{T.toAd}</button></div>}</div>}
      {!isAd && ok && !ok.consentAsk && ok.noMarketing > 0 && <div className="sd-banner"><LkIcon name="info" /><div><b>{T.noMktTitle}</b>{f(T.noMktBody, { n: ok.noMarketing })}</div></div>}
      <div className="sd-fld"><span className="lb">{T.when}</span>
        <span className="sd-seg2 lg" role="group" aria-label={T.when}>
          <button type="button" aria-pressed={mode === "now"} onClick={() => setMode("now")}>{T.now}</button>
          <button type="button" aria-pressed={mode === "later"} onClick={() => setMode("later")}>{T.later}</button></span>
        {mode === "later" && <input className="sd-input" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label={T.later} />}
        {isAd && ok?.isNight && ok.nightMissing > 0 && <>
          <div className="sd-banner warn"><LkIcon name="alert" /><div><b>{T.nightTitle}</b>{f(T.nightBody, { n: ok.nightMissing })}</div></div>
          <div className="sd-kind">
            <label className={`sd-ko${night === "defer" ? " on" : ""}`}><input type="radio" name="night" checked={night === "defer"} onChange={() => setNight("defer")} /><span><b>{T.nightDefer}</b>{ok.deferTo && <span>{f(T.nightDeferD, { time: timeOf(ok.deferTo) })}</span>}</span></label>
            <label className={`sd-ko${night === "drop" ? " on" : ""}`}><input type="radio" name="night" checked={night === "drop"} onChange={() => setNight("drop")} /><span><b>{T.nightDrop}</b><span>{T.nightDropD}</span></span></label></div></>}</div>
      {isAd && <div className="sd-chk"><span>{T.autoTag}</span><span>{T.autoSender}</span><span>{T.autoUnsub}</span></div>}
      {isAd && ok?.firstAd && <label className="sd-ack"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /><span><b>{T.ackTitle}</b> {f(T.ackBody, { brand: brandName })}</span></label>}
      {isAd && ok && ok.limit !== null && <div className="sd-fld"><span className="lb" style={{ display: "flex", justifyContent: "space-between" }}><span>{T.limitTitle}</span><span className="num" style={{ fontWeight: 400 }}>{f(T.limitMeter, { used: ok.used, limit: ok.limit })}</span></span>
        <div className={`sd-meter${over ? " dg" : ""}`}><i style={{ width: `${Math.min(100, Math.round(((ok.used + ok.total) / ok.limit) * 100))}%` }} /></div></div>}
      {short > 0 && credits != null && ok && mailRate != null && <div className="sd-fld"><span className="lb" style={{ display: "flex", justifyContent: "space-between" }}><span>{T.creditNeed}</span><span className="num" style={{ fontWeight: 400 }}>{f(T.creditMeter, { need: need.toLocaleString(), left: credits.toLocaleString() })}</span></span>
        <div className="sd-meter dg"><i style={{ width: "100%" }} /></div>
        <small className="sd-muted">{f(T.creditCalc, { n: ok.total.toLocaleString() })}<CreditCost n={mailRate} per={T.creditPer} locale={locale} /></small>
        <div className="sd-banner dg" role="alert"><LkIcon name="alert" /><div><b>{f(T.creditShortTitle, { n: short.toLocaleString() })}</b>{T.creditShortBody}</div><div className="ba"><a className="sd-btn xs" href={`/console/${ws}/settings/plan#charge`}>{T.creditCharge}</a></div></div></div>}
      {err && <div className="sd-ferr" role="alert"><LkIcon name="alert" />{err}</div>}
    </Modal>
  );
}
