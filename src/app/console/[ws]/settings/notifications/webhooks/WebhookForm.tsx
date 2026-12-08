"use client";

import { useTimeout } from "@/hooks/useTimeout";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { INTL_LOCALE, t, type Locale } from "@/lib/i18n";
import Link from "next/link";
import {
  previewWebhookConfig, revealWebhookSecret, rotateWebhookSecret, saveWebhookConfig, testWebhookConfig, webhookDeliveries,
} from "../actions";

type KV = { key: string; value: string; enabled: boolean };
type Body = { type: "none" | "form" | "json" | "raw"; form: KV[]; json: string; raw: string; content_type: string };
type Preset = "custom" | "slack" | "discord" | "teams" | "google_chat";
export type WebhookState = {
  name: string; preset: Preset; events: string[]; include_contact: boolean; method: string; url: string; query: KV[]; headers: KV[]; body: Body;
};
export type DeliveryItem = { id: string; status: string; response_status: number | null; duration_ms: number | null; test: boolean; created_at: string; notifications: { type: string } | null };

const PRESETS: { key: Preset; label: string | null; icon: string | null }[] = [
  { key: "custom", label: null, icon: null },
  { key: "slack", label: "Slack", icon: "/brands/slack.png" },
  { key: "discord", label: "Discord", icon: "/brands/discord.svg" },
  { key: "teams", label: "Microsoft Teams", icon: "/brands/teams.png" },
  { key: "google_chat", label: "Google Chat", icon: "/brands/google-chat.png" },
];
// 프리셋이 만드는 본문(직접 설정으로 바꿀 때 채운다). 서버 webhook.ts 의 presetBody 와 같은 모양
const presetJson = (L: Locale): Record<Exclude<Preset, "custom">, string> => ({
  slack: '{\n  "text": "' + t(L, "settings.webhook.presetSlackText") + '",\n  "attachments": [{\n    "color": "#344FE0",\n    "title": "{{display.name}}",\n    "title_link": "{{url}}",\n    "text": "{{lines}}",\n    "footer": "{{page}}",\n    "ts": {{ts}},\n    "mrkdwn_in": ["text"]\n  }]\n}',
  discord: '{\n  "content": "**{{title}}**\\n{{lines}}\\n{{url}}"\n}',
  teams: '{\n  "text": "**{{title}}**\\n\\n{{lines}}\\n\\n[' + t(L, "settings.webhook.presetTeamsOpen") + ']({{url}})"\n}',
  google_chat: '{\n  "text": "{{title}}\\n{{lines}}\\n{{url}}"\n}',
});
type SlackMsg = { text: string; attachments?: { title?: string; title_link?: string; text?: string; footer?: string; ts?: number }[] };
// Slack 이 이스케이프된 &amp; &lt; &gt; 를 되돌려 보여 주는 것과 같게 그린다
const unesc = (x: string) => x.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
function SlackPreview({ m, L }: { m: SlackMsg; L: Locale }) {
  const a = m.attachments?.[0];
  const time = a?.ts ? new Date(a.ts * 1000).toLocaleTimeString(INTL_LOCALE[L], { hour: "numeric", minute: "2-digit" }) : "";
  return (
    <div className="q-slk" aria-label={t(L, "settings.webhook.slackPreviewAria")}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="q-slk-av" src="/brand/quiry-symbol.svg" alt="" width={36} height={36} />
      <div className="q-slk-b">
        <p className="q-slk-h"><b>quiry</b><span className="q-slk-app">{t(L, "settings.webhook.slackApp")}</span><span className="q-slk-t">{time}</span></p>
        <p>{unesc(m.text)}</p>
        {a && (
          <div className="q-slk-att">
            <span className="q-slk-name">{unesc(a.title ?? "")}</span>
            <p>{unesc(a.text ?? "")}</p>
            {a.footer && <p className="q-slk-foot">{unesc(a.footer)}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
export const NEW_STATE: WebhookState = {
  name: "", preset: "custom", events: ["conversation.opened", "message.from_contact"], include_contact: false, method: "POST", url: "", query: [], headers: [],
  body: { type: "json", form: [], json: '{\n  "type": "{{event}}",\n  "title": "{{title}}",\n  "message": "{{lines}}",\n  "conversation": "{{conversation.id}}",\n  "site": "{{widget.name}}",\n  "link": "{{url}}",\n  "sent_at": "{{sent_at}}"\n}', raw: "", content_type: "text/plain" },
};
const EVENT_KEY: Record<string, string> = { "conversation.opened": "settings.notifications.type.conversationOpened", "message.from_contact": "settings.webhook.eventMessage", test: "settings.webhook.test" };
const VARS = ["event", "title", "lines", "url", "conversation.id", "widget.name", "sent_at", "contact.name", "contact.email", "started_via", "form.id", "form.name"];
// 화면의 선택지 하나가 여섯 이벤트를 함께 켜고 끈다
const FORM_EVENTS = ["form.created", "form.updated", "form.status_changed", "form.deleted", "form.locked", "form.unlocked"];
const FORM_EVENT_KEY = "settings.webhook.eventForm";
const BODY_TYPES = [["none", "common.none"], ["form", "settings.webhook.bodyKeyValue"], ["json", null], ["raw", "settings.webhook.bodyRaw"]] as const;
const when = (iso: string, L: Locale) => new Date(iso).toLocaleString(INTL_LOCALE[L], { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
const secs = (ms: number | null, L: Locale) => (ms == null ? "" : t(L, "settings.webhook.seconds", { seconds: (ms / 1000).toFixed(1) }));
const X = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>;
const PLUS = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;
const CODE = <svg className="q-plogo-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m16 18 6-6-6-6M8 6l-6 6 6 6" /></svg>;

function KVTable({ rows, onChange, fixed, L }: { rows: KV[]; onChange: (r: KV[]) => void; fixed?: React.ReactNode; L: Locale }) {
  const set = (i: number, p: Partial<KV>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  return (
    <>
      <div className="q-table-wrap">
        <table className="q-table kv">
          <thead><tr><th style={{ width: 52 }}><span className="sr-only">{t(L, "settings.notifications.colEnabled")}</span></th><th>{t(L, "settings.widgets.key")}</th><th>{t(L, "settings.webhook.value")}</th><th style={{ width: 64 }}><span className="sr-only">{t(L, "common.delete")}</span></th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td><label className="q-check"><input type="checkbox" checked={r.enabled} onChange={(e) => set(i, { enabled: e.target.checked })} /><span className="sr-only">{t(L, "settings.notifications.colEnabled")}</span></label></td>
                <td><input className="q-input sm mono" value={r.key} aria-label={t(L, "settings.widgets.key")} onChange={(e) => set(i, { key: e.target.value })} /></td>
                <td><input className="q-input sm mono" value={r.value} aria-label={t(L, "settings.webhook.value")} onChange={(e) => set(i, { value: e.target.value })} /></td>
                <td style={{ textAlign: "right" }}><button type="button" className="q-btn ghost xs" aria-label={t(L, "settings.webhook.deleteRow")} onClick={() => onChange(rows.filter((_, j) => j !== i))}>{X}</button></td>
              </tr>
            ))}
            {fixed}
          </tbody>
        </table>
      </div>
      <div><button type="button" className="q-btn ghost xs" onClick={() => onChange([...rows, { key: "", value: "", enabled: true }])}>{PLUS}{t(L, "settings.webhook.addRow")}</button></div>
    </>
  );
}

const clean = (l: KV[]) => l.filter((r) => r.key.trim() || r.value.trim());
const payload = (s: WebhookState) => ({
  preset: s.preset, events: s.events, include_contact: s.include_contact, method: s.method, url: s.url.trim(),
  query: clean(s.query), headers: clean(s.headers), body: { ...s.body, form: clean(s.body.form) },
});

export default function WebhookForm({ ws, site, siteId, id, initial, deliveries: d0, locale: L, formOn = true, sendOn = false }: { formOn?: boolean; sendOn?: boolean; locale: Locale; ws: string; site: string | null; siteId: string | null; id: string | null; initial: WebhookState; deliveries: DeliveryItem[] }) {
  const router = useRouter();
  const back = site ? `/console/${ws}/settings/sites/${site}/notifications` : `/console/${ws}/settings/notifications`;
  const [s, setS] = useState(initial);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState("");
  const [slack, setSlack] = useState<SlackMsg | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [deliveries, setDeliveries] = useState(d0);
  const focusEl = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const preset = s.preset !== "custom";
  const pinfo = PRESETS.find((p) => p.key === s.preset)!;
  const presetLabel = (p: { label: string | null }) => p.label ?? t(L, "settings.webhook.presetCustom");
  const bodyLabel = (k: string | null) => (k ? t(L, k) : "JSON");
  const up = (p: Partial<WebhookState>) => setS((c) => ({ ...c, ...p }));
  const upBody = (p: Partial<Body>) => setS((c) => ({ ...c, body: { ...c.body, ...p } }));

  const key = useMemo(() => JSON.stringify(payload(s)), [s]);
  useTimeout(async () => {
      const r = await previewWebhookConfig(ws, JSON.parse(key), siteId);
      if (!r.ok) { setPreview(r.error === "invalid_json" ? t(L, "settings.webhook.previewInvalidJson") : r.error === "header_newline" ? t(L, "webhook.error.headerNewline") : t(L, "settings.webhook.previewNeedUrl")); return; }
      const q = r.request;
      let body = q.body ?? "";
      try { body = JSON.stringify(JSON.parse(body), null, 2); } catch { /* 그대로 */ }
      try { const j = JSON.parse(q.body ?? ""); setSlack(key.includes('"preset":"slack"') && typeof j.text === "string" ? j : null); } catch { setSlack(null); }
      setPreview(`${q.method} ${q.url}\n${Object.entries(q.headers).map(([k, v]) => `${k}: ${v}`).join("\n")}${q.body != null ? `\n\n${body}` : ""}`);
  }, 400, [key, ws, L]);

  const insertVar = (v: string) => {
    const el = focusEl.current ?? bodyRef.current;
    if (!el) return;
    el.focus();
    el.setRangeText(`{{${v}}}`, el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length, "end");
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };
  // 마지막으로 커서가 있던 입력 칸(변수 버튼이 거기에 넣는다)
  const track = (e: React.FocusEvent<HTMLElement>) => {
    const t = e.target;
    if ((t instanceof HTMLInputElement && t.type === "text") || t instanceof HTMLTextAreaElement) focusEl.current = t;
  };

  const toCustom = () => {
    if (s.preset === "custom") return;
    up({ preset: "custom", method: "POST", query: [], headers: [], body: { ...s.body, type: "json", json: presetJson(L)[s.preset as Exclude<Preset, "custom">] } });
  };
  const save = async () => {
    setBusy(true); setErr("");
    const r = await saveWebhookConfig(ws, id, s.name, payload(s), siteId);
    setBusy(false);
    if (!r.ok) { if (r.error === "webhook_limit") router.replace(`${back}?lock=webhook`); else setErr(r.error); return; }
    router.push(back);
    router.refresh();
  };
  const test = async () => {
    if (!id) return;
    setBusy(true); setErr(""); setResult(null);
    const sv = await saveWebhookConfig(ws, id, s.name, payload(s), siteId);
    if (!sv.ok) { setBusy(false); if (sv.error === "webhook_limit") router.replace(`${back}?lock=webhook`); else setErr(sv.error); return; }
    const r = await testWebhookConfig(ws, id);
    setBusy(false);
    if (!r.ok) setResult({ ok: false, text: r.error === "invalid_json" ? t(L, "settings.webhook.testInvalidJson") : t(L, "settings.webhook.testFailed") });
    else if (r.status === "sent") setResult({ ok: true, text: `${r.response_status} OK · ${secs(r.duration_ms, L)}` });
    else setResult({ ok: false, text: r.response_status ? t(L, "settings.webhook.testHttpError", { status: r.response_status, duration: secs(r.duration_ms, L) }) : t(L, "settings.webhook.testNoConnection") });
    setDeliveries((await webhookDeliveries(ws, id)) as DeliveryItem[]);
  };
  const reveal = async () => { if (!id) return; setSecret(secret === null ? await revealWebhookSecret(ws, id) : null); };
  const rotate = async () => {
    if (!id || !confirm(t(L, "settings.webhook.rotateConfirm"))) return;
    setSecret(await rotateWebhookSecret(ws, id));
  };

  const ctype = s.body.type === "form" ? "application/x-www-form-urlencoded" : s.body.type === "raw" ? s.body.content_type || "text/plain" : "application/json";
  const noBody = s.method === "GET" || s.body.type === "none";

  return (
    <>
      <header className="q-head" style={{ flexDirection: "column", alignItems: "flex-start", gap: 6 }}>
        <Link className="q-link q-backlink" href={back}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>{t(L, "settings.nav.notifications")}</Link>
        <h1>{id ? t(L, "settings.webhook.editTitle") : t(L, "settings.notifications.addWebhook")}</h1>
      </header>
      {err && <p className="q-flash err" role="alert">{err}</p>}

      <section className="q-sec" style={{ borderTop: 0, paddingTop: 0 }}>
        <h2>{t(L, "settings.webhook.basics")}</h2>
        <div className="q-frow"><span className="lbl">{t(L, "settings.webhook.preset")}</span>
          <span className="q-seg" role="radiogroup" aria-label={t(L, "settings.webhook.preset")}>
            {PRESETS.map((p) => (
              <label key={p.key} className={`q-sgi${s.preset === p.key ? " on" : ""}`}>
                <input type="radio" name="preset" checked={s.preset === p.key} onChange={() => up({ preset: p.key })} />
                {p.icon ? <img className="q-plogo" src={p.icon} alt="" width={16} height={16} /> : CODE}{presetLabel(p)}
              </label>
            ))}
          </span>
        </div>
        <label className="q-frow"><span className="lbl">{t(L, "common.name")}</span><input className="q-input" value={s.name} onChange={(e) => up({ name: e.target.value })} placeholder={preset ? t(L, "settings.webhook.namePlaceholderPreset", { service: presetLabel(pinfo) }) : t(L, "settings.webhook.namePlaceholderCustom")} style={{ maxWidth: 360 }} /></label>
        <div className="q-frow"><span className="lbl">{t(L, "settings.webhook.sendWhen")}</span>
          <span className="q-frow-ctl" role="group" aria-label={t(L, "settings.webhook.sendWhen")}>
            {(["conversation.opened", "message.from_contact"] as const).map((e) => (
              <label key={e} className="q-check"><input type="checkbox" checked={s.events.includes(e)} onChange={(ev) => up({ events: ev.target.checked ? [...s.events, e] : s.events.filter((x) => x !== e) })} /> {t(L, EVENT_KEY[e])}</label>
            ))}
            {formOn && <label className="q-check"><input type="checkbox" checked={s.events.includes("form.created")} onChange={(ev) => up({ events: ev.target.checked ? [...s.events.filter((x) => !FORM_EVENTS.includes(x)), ...FORM_EVENTS] : s.events.filter((x) => !FORM_EVENTS.includes(x)) })} /> {t(L, FORM_EVENT_KEY)}</label>}
            {sendOn && (["send.sent", "contact.send_pref_changed"] as const).map((e) => (
              <label key={e} className="q-check"><input type="checkbox" checked={s.events.includes(e)} onChange={(ev) => up({ events: ev.target.checked ? [...s.events.filter((x) => x !== e), e] : s.events.filter((x) => x !== e) })} /> {t(L, e === "send.sent" ? "settings.webhook.eventSendSent" : "settings.webhook.eventSendPref")}</label>
            ))}
            <label className="q-check"><input type="checkbox" checked={s.events.includes("contact.attributed")} onChange={(ev) => up({ events: ev.target.checked ? [...s.events.filter((x) => x !== "contact.attributed"), "contact.attributed"] : s.events.filter((x) => x !== "contact.attributed") })} /> {t(L, "settings.webhook.eventAttributed")}</label>
          </span>
        </div>
        <div className="q-frow"><span className="lbl">{t(L, "settings.webhook.contactInfo")}</span>
          <label className="q-check"><input type="checkbox" checked={s.include_contact} onChange={(e) => up({ include_contact: e.target.checked })} /> {t(L, "settings.webhook.includeContact")}</label>
        </div>
      </section>

      <section className="q-sec" onFocusCapture={track}>
        <div className="q-sech"><h2>{t(L, "settings.webhook.request")}</h2>{preset && <button type="button" className="q-btn ghost xs" onClick={toCustom}>{t(L, "settings.webhook.switchToCustom")}</button>}</div>
        {preset ? (
          <>
            <label className="q-frow"><span className="lbl">{t(L, "settings.webhook.presetUrl", { service: presetLabel(pinfo) })}</span><input className="q-input mono" value={s.url} onChange={(e) => up({ url: e.target.value })} placeholder="https://" /></label>
            <div className="q-frow"><span className="lbl">{t(L, "settings.webhook.format")}</span><span className="q-frow-ctl"><span className="q-chip">POST</span><span className="q-chip">JSON</span><span className="q-muted">{t(L, "settings.webhook.formatDesc")}</span></span></div>
          </>
        ) : (
          <>
            <div className="q-reqline">
              <label className="sr-only" htmlFor="wh-method">{t(L, "settings.webhook.method")}</label>
              <select id="wh-method" className="q-input mono" style={{ width: 120 }} value={s.method} onChange={(e) => up({ method: e.target.value })}>{["POST", "PUT", "PATCH", "GET"].map((m) => <option key={m}>{m}</option>)}</select>
              <label className="sr-only" htmlFor="wh-url">{t(L, "settings.webhook.url")}</label>
              <input id="wh-url" className="q-input mono" value={s.url} onChange={(e) => up({ url: e.target.value })} placeholder="https://api.example.com/hooks/quiry" />
            </div>
            <div className="q-kvsec"><div className="q-sech"><h3>{t(L, "settings.webhook.queryParams")}</h3></div><KVTable L={L} rows={s.query} onChange={(query) => up({ query })} /></div>
            <div className="q-kvsec"><div className="q-sech"><h3>{t(L, "settings.webhook.headers")}</h3></div>
              <KVTable L={L} rows={s.headers} onChange={(headers) => up({ headers })} fixed={<>
                {!noBody && <tr className="fixed"><td /><td className="q-code-cell">Content-Type</td><td className="q-code-cell">{ctype} <span className="q-chip">{t(L, "settings.webhook.matchesBodyType")}</span></td><td /></tr>}
                <tr className="fixed"><td /><td className="q-code-cell">x-quiry-signature</td><td className="q-code-cell">{t(L, "settings.webhook.hmacSignature")} <span className="q-chip">{t(L, "settings.webhook.always")}</span></td><td /></tr>
                <tr className="fixed"><td /><td className="q-code-cell">x-quiry-notification</td><td className="q-code-cell">{t(L, "settings.webhook.notificationId")} <span className="q-chip">{t(L, "settings.webhook.always")}</span></td><td /></tr>
              </>} />
            </div>
            <div className="q-kvsec"><div className="q-sech"><h3>{t(L, "settings.webhook.body")}</h3></div>
              {s.method === "GET" ? <p className="q-muted">{t(L, "settings.webhook.getNoBody")}</p> : (<>
                <div className="q-seg" role="radiogroup" aria-label={t(L, "settings.webhook.bodyType")}>
                  {BODY_TYPES.map(([k, l]) => (
                    <label key={k} className={`q-sgi${s.body.type === k ? " on" : ""}`}><input type="radio" name="bt" checked={s.body.type === k} onChange={() => upBody({ type: k })} /> {bodyLabel(l)}</label>
                  ))}
                </div>
                {s.body.type === "form" && <KVTable L={L} rows={s.body.form} onChange={(form) => upBody({ form })} />}
                {(s.body.type === "json" || s.body.type === "raw") && (<>
                  <label className="sr-only" htmlFor="wh-body">{t(L, "settings.webhook.body")}</label>
                  <textarea id="wh-body" ref={bodyRef} className="q-textarea mono" style={{ minHeight: 232 }} value={s.body.type === "json" ? s.body.json : s.body.raw}
                    onChange={(e) => upBody(s.body.type === "json" ? { json: e.target.value } : { raw: e.target.value })} />
                </>)}
                {s.body.type === "raw" && <label className="q-frow"><span className="lbl">Content-Type</span><input className="q-input mono" value={s.body.content_type} onChange={(e) => upBody({ content_type: e.target.value })} style={{ maxWidth: 360 }} /></label>}
                {s.body.type !== "none" && (
                  <div className="q-vars" role="group" aria-label={t(L, "settings.webhook.insertVariable")}>
                    <span className="q-muted">{t(L, "settings.webhook.variables")}</span>
                    {VARS.map((v) => <button key={v} type="button" className="q-var" disabled={v.startsWith("contact.") && !s.include_contact} onClick={() => insertVar(v)}>{`{{${v}}}`}</button>)}
                  </div>
                )}
              </>)}
            </div>
          </>
        )}
      </section>

      <section className="q-sec">
        <div className="q-sech"><h2>{t(L, "settings.webhook.preview")}</h2>
          <span className="q-actions">
            {result && <span className={`q-chip dot ${result.ok ? "success" : "danger"}`} role="status">{result.text}</span>}
            <button type="button" className="q-btn outline xs" onClick={test} disabled={!id || busy} title={id ? undefined : t(L, "settings.webhook.saveBeforeTest")}>{t(L, "settings.webhook.sendTest")}</button>
          </span>
        </div>
        {slack && <SlackPreview m={slack} L={L} />}
        {slack ? (
          <details className="q-details"><summary>{t(L, "settings.webhook.payloadJson")}</summary><pre className="q-code" aria-live="polite">{preview}</pre></details>
        ) : <pre className="q-code" aria-live="polite">{preview}</pre>}
      </section>

      {id && !preset && (
        <section className="q-sec">
          <h2>{t(L, "settings.webhook.signature")}</h2>
          <div className="q-frow"><span className="lbl">{t(L, "settings.widgets.signingSecret")}</span>
            <span className="q-frow-ctl">
              <input className="q-input mono" value={secret ?? "whsec_••••••••••••••••••••"} readOnly style={{ maxWidth: 360 }} aria-label={t(L, "settings.widgets.signingSecret")} />
              <button type="button" className="q-btn outline xs" onClick={reveal}>{secret === null ? t(L, "settings.webhook.show") : t(L, "settings.webhook.hide")}</button>
              <button type="button" className="q-btn outline xs" onClick={rotate}>{t(L, "settings.webhook.regenerate")}</button>
            </span>
          </div>
        </section>
      )}

      {id && (
        <section className="q-sec">
          <h2>{t(L, "settings.webhook.recentDeliveries")}</h2>
          <div className="q-table-wrap">
            <table className="q-table">
              <thead><tr><th>{t(L, "settings.webhook.colSentAt")}</th><th>{t(L, "settings.nav.notifications")}</th><th>{t(L, "settings.webhook.colResult")}</th><th>{t(L, "settings.webhook.colResponse")}</th></tr></thead>
              <tbody>
                {deliveries.length === 0 && <tr><td colSpan={4} className="q-none">{t(L, "settings.webhook.noDeliveries")}</td></tr>}
                {deliveries.map((d) => (
                  <tr key={d.id}>
                    <td className="q-num">{when(d.created_at, L)}</td>
                    <td>{d.test ? t(L, "settings.webhook.test") : t(L, EVENT_KEY[d.notifications?.type ?? ""] ?? (d.notifications?.type.startsWith("form.") ? FORM_EVENT_KEY : "settings.nav.notifications"))}</td>
                    <td><span className={`q-chip dot ${d.status === "sent" ? "success" : "danger"}`}>{d.status === "sent" ? t(L, "settings.webhook.statusSent") : t(L, "settings.webhook.statusFailed")}</span></td>
                    <td className="q-num">{d.response_status ? `${d.response_status} · ${secs(d.duration_ms, L)}` : t(L, "settings.webhook.noResponse")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div className="q-actions q-foot">
        <button type="button" className="q-btn" onClick={save} disabled={busy}>{t(L, "common.save")}</button>
        <Link className="q-btn outline" href={back}>{t(L, "common.cancel")}</Link>
      </div>
    </>
  );
}
