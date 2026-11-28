"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { INTL_LOCALE } from "@/lib/i18n";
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

const PRESETS: { key: Preset; label: string; icon: string | null }[] = [
  { key: "custom", label: "직접 설정", icon: null },
  { key: "slack", label: "Slack", icon: "/brands/slack.png" },
  { key: "discord", label: "Discord", icon: "/brands/discord.svg" },
  { key: "teams", label: "Microsoft Teams", icon: "/brands/teams.png" },
  { key: "google_chat", label: "Google Chat", icon: "/brands/google-chat.png" },
];
// 프리셋이 만드는 본문(직접 설정으로 바꿀 때 채운다). 서버 webhook.ts 의 presetBody 와 같은 모양
const PRESET_JSON: Record<Exclude<Preset, "custom">, string> = {
  slack: '{\n  "text": "{{display.name}} 님이 메시지를 보냈어요 ({{workspace.name}})",\n  "attachments": [{\n    "color": "#344FE0",\n    "title": "{{display.name}}",\n    "title_link": "{{url}}",\n    "text": "{{lines}}",\n    "footer": "{{page}}",\n    "ts": {{ts}},\n    "mrkdwn_in": ["text"]\n  }]\n}',
  discord: '{\n  "content": "**{{title}}**\\n{{lines}}\\n{{url}}"\n}',
  teams: '{\n  "text": "**{{title}}**\\n\\n{{lines}}\\n\\n[열기]({{url}})"\n}',
  google_chat: '{\n  "text": "{{title}}\\n{{lines}}\\n{{url}}"\n}',
};
type SlackMsg = { text: string; attachments?: { title?: string; title_link?: string; text?: string; footer?: string; ts?: number }[] };
// Slack 이 이스케이프된 &amp; &lt; &gt; 를 되돌려 보여 주는 것과 같게 그린다
const unesc = (x: string) => x.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
function SlackPreview({ m }: { m: SlackMsg }) {
  const a = m.attachments?.[0];
  const time = a?.ts ? new Date(a.ts * 1000).toLocaleTimeString(INTL_LOCALE.ko, { hour: "numeric", minute: "2-digit" }) : "";
  return (
    <div className="q-slk" aria-label="Slack 에서 보이는 모양">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="q-slk-av" src="/brand/quiry-symbol.svg" alt="" width={36} height={36} />
      <div className="q-slk-b">
        <p className="q-slk-h"><b>quiry</b><span className="q-slk-app">앱</span><span className="q-slk-t">{time}</span></p>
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
const EVENT_LABEL: Record<string, string> = { "conversation.opened": "새 문의", "message.from_contact": "고객 메시지", test: "시험" };
const VARS = ["event", "title", "lines", "url", "conversation.id", "widget.name", "sent_at", "contact.name", "contact.email"];
const BODY_TYPES = [["none", "없음"], ["form", "키-값"], ["json", "JSON"], ["raw", "직접 입력"]] as const;
const when = (iso: string) => new Date(iso).toLocaleString(INTL_LOCALE.ko, { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
const secs = (ms: number | null) => (ms == null ? "" : `${(ms / 1000).toFixed(1)}초`);
const X = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>;
const PLUS = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;
const CODE = <svg className="q-plogo-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m16 18 6-6-6-6M8 6l-6 6 6 6" /></svg>;

function KVTable({ rows, onChange, fixed }: { rows: KV[]; onChange: (r: KV[]) => void; fixed?: React.ReactNode }) {
  const set = (i: number, p: Partial<KV>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  return (
    <>
      <div className="q-table-wrap">
        <table className="q-table kv">
          <thead><tr><th style={{ width: 52 }}><span className="sr-only">사용</span></th><th>키</th><th>값</th><th style={{ width: 64 }}><span className="sr-only">삭제</span></th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td><label className="q-check"><input type="checkbox" checked={r.enabled} onChange={(e) => set(i, { enabled: e.target.checked })} /><span className="sr-only">사용</span></label></td>
                <td><input className="q-input sm mono" value={r.key} aria-label="키" onChange={(e) => set(i, { key: e.target.value })} /></td>
                <td><input className="q-input sm mono" value={r.value} aria-label="값" onChange={(e) => set(i, { value: e.target.value })} /></td>
                <td style={{ textAlign: "right" }}><button type="button" className="q-btn ghost xs" aria-label="줄 삭제" onClick={() => onChange(rows.filter((_, j) => j !== i))}>{X}</button></td>
              </tr>
            ))}
            {fixed}
          </tbody>
        </table>
      </div>
      <div><button type="button" className="q-btn ghost xs" onClick={() => onChange([...rows, { key: "", value: "", enabled: true }])}>{PLUS}줄 추가</button></div>
    </>
  );
}

const clean = (l: KV[]) => l.filter((r) => r.key.trim() || r.value.trim());
const payload = (s: WebhookState) => ({
  preset: s.preset, events: s.events, include_contact: s.include_contact, method: s.method, url: s.url.trim(),
  query: clean(s.query), headers: clean(s.headers), body: { ...s.body, form: clean(s.body.form) },
});

export default function WebhookForm({ ws, id, initial, deliveries: d0 }: { ws: string; id: string | null; initial: WebhookState; deliveries: DeliveryItem[] }) {
  const router = useRouter();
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
  const up = (p: Partial<WebhookState>) => setS((c) => ({ ...c, ...p }));
  const upBody = (p: Partial<Body>) => setS((c) => ({ ...c, body: { ...c.body, ...p } }));

  const key = useMemo(() => JSON.stringify(payload(s)), [s]);
  useEffect(() => {
    const t = setTimeout(async () => {
      const r = await previewWebhookConfig(ws, JSON.parse(key));
      if (!r.ok) { setPreview(r.error === "invalid_json" ? "JSON 형식이 올바르지 않아 미리 볼 수 없어요." : r.error === "header_newline" ? "헤더에 줄바꿈을 넣을 수 없어요." : "주소를 입력하면 미리 볼 수 있어요."); return; }
      const q = r.request;
      let body = q.body ?? "";
      try { body = JSON.stringify(JSON.parse(body), null, 2); } catch { /* 그대로 */ }
      try { const j = JSON.parse(q.body ?? ""); setSlack(key.includes('"preset":"slack"') && typeof j.text === "string" ? j : null); } catch { setSlack(null); }
      setPreview(`${q.method} ${q.url}\n${Object.entries(q.headers).map(([k, v]) => `${k}: ${v}`).join("\n")}${q.body != null ? `\n\n${body}` : ""}`);
    }, 400);
    return () => clearTimeout(t);
  }, [key, ws]);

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
    up({ preset: "custom", method: "POST", query: [], headers: [], body: { ...s.body, type: "json", json: PRESET_JSON[s.preset as Exclude<Preset, "custom">] } });
  };
  const save = async () => {
    setBusy(true); setErr("");
    const r = await saveWebhookConfig(ws, id, s.name, payload(s));
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    router.push(`/console/${ws}/settings/notifications`);
    router.refresh();
  };
  const test = async () => {
    if (!id) return;
    setBusy(true); setErr(""); setResult(null);
    const sv = await saveWebhookConfig(ws, id, s.name, payload(s));
    if (!sv.ok) { setBusy(false); setErr(sv.error); return; }
    const r = await testWebhookConfig(ws, id);
    setBusy(false);
    if (!r.ok) setResult({ ok: false, text: r.error === "invalid_json" ? "JSON 형식이 올바르지 않아 보내지 않았어요" : "시험을 보내지 못했어요" });
    else if (r.status === "sent") setResult({ ok: true, text: `${r.response_status} OK · ${secs(r.duration_ms)}` });
    else setResult({ ok: false, text: r.response_status ? `${r.response_status} 오류 · ${secs(r.duration_ms)}` : "받는 주소에 연결하지 못했어요" });
    setDeliveries((await webhookDeliveries(ws, id)) as DeliveryItem[]);
  };
  const reveal = async () => { if (!id) return; setSecret(secret === null ? await revealWebhookSecret(ws, id) : null); };
  const rotate = async () => {
    if (!id || !confirm("이전 서명 비밀값은 바로 쓸 수 없게 돼요. 새로 발급할까요?")) return;
    setSecret(await rotateWebhookSecret(ws, id));
  };

  const ctype = s.body.type === "form" ? "application/x-www-form-urlencoded" : s.body.type === "raw" ? s.body.content_type || "text/plain" : "application/json";
  const noBody = s.method === "GET" || s.body.type === "none";

  return (
    <>
      <header className="q-head" style={{ flexDirection: "column", alignItems: "flex-start", gap: 6 }}>
        <Link className="q-link q-backlink" href={`/console/${ws}/settings/notifications`}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>알림</Link>
        <h1>{id ? "웹훅 편집" : "웹훅 추가"}</h1>
      </header>
      {err && <p className="q-flash err" role="alert">{err}</p>}

      <section className="q-sec" style={{ borderTop: 0, paddingTop: 0 }}>
        <h2>기본</h2>
        <div className="q-frow"><span className="lbl">프리셋</span>
          <span className="q-seg" role="radiogroup" aria-label="프리셋">
            {PRESETS.map((p) => (
              <label key={p.key} className={`q-sgi${s.preset === p.key ? " on" : ""}`}>
                <input type="radio" name="preset" checked={s.preset === p.key} onChange={() => up({ preset: p.key })} />
                {p.icon ? <img className="q-plogo" src={p.icon} alt="" width={16} height={16} /> : CODE}{p.label}
              </label>
            ))}
          </span>
        </div>
        <label className="q-frow"><span className="lbl">이름</span><input className="q-input" value={s.name} onChange={(e) => up({ name: e.target.value })} placeholder={preset ? `${pinfo.label} 문의 알림` : "사내 CRM 연동"} style={{ maxWidth: 360 }} /></label>
        <div className="q-frow"><span className="lbl">보낼 때</span>
          <span className="q-frow-ctl" role="group" aria-label="보낼 때">
            {(["conversation.opened", "message.from_contact"] as const).map((e) => (
              <label key={e} className="q-check"><input type="checkbox" checked={s.events.includes(e)} onChange={(ev) => up({ events: ev.target.checked ? [...s.events, e] : s.events.filter((x) => x !== e) })} /> {EVENT_LABEL[e]}</label>
            ))}
          </span>
        </div>
        <div className="q-frow"><span className="lbl">고객 정보</span>
          <label className="q-check"><input type="checkbox" checked={s.include_contact} onChange={(e) => up({ include_contact: e.target.checked })} /> 고객 이름과 연락처를 보내기</label>
        </div>
      </section>

      <section className="q-sec" onFocusCapture={track}>
        <div className="q-sech"><h2>요청</h2>{preset && <button type="button" className="q-btn ghost xs" onClick={toCustom}>직접 설정으로 바꾸기</button>}</div>
        {preset ? (
          <>
            <label className="q-frow"><span className="lbl">{pinfo.label} 웹훅 주소</span><input className="q-input mono" value={s.url} onChange={(e) => up({ url: e.target.value })} placeholder="https://" /></label>
            <div className="q-frow"><span className="lbl">보내는 모양</span><span className="q-frow-ctl"><span className="q-chip">POST</span><span className="q-chip">JSON</span><span className="q-muted">제목, 메시지, 열기 링크</span></span></div>
          </>
        ) : (
          <>
            <div className="q-reqline">
              <label className="sr-only" htmlFor="wh-method">메서드</label>
              <select id="wh-method" className="q-input mono" style={{ width: 120 }} value={s.method} onChange={(e) => up({ method: e.target.value })}>{["POST", "PUT", "PATCH", "GET"].map((m) => <option key={m}>{m}</option>)}</select>
              <label className="sr-only" htmlFor="wh-url">주소</label>
              <input id="wh-url" className="q-input mono" value={s.url} onChange={(e) => up({ url: e.target.value })} placeholder="https://api.example.com/hooks/quiry" />
            </div>
            <div className="q-kvsec"><div className="q-sech"><h3>쿼리 파라미터</h3></div><KVTable rows={s.query} onChange={(query) => up({ query })} /></div>
            <div className="q-kvsec"><div className="q-sech"><h3>헤더</h3></div>
              <KVTable rows={s.headers} onChange={(headers) => up({ headers })} fixed={<>
                {!noBody && <tr className="fixed"><td /><td className="q-code-cell">Content-Type</td><td className="q-code-cell">{ctype} <span className="q-chip">본문 형식에 맞춤</span></td><td /></tr>}
                <tr className="fixed"><td /><td className="q-code-cell">x-quiry-signature</td><td className="q-code-cell">HMAC-SHA256 서명 <span className="q-chip">항상</span></td><td /></tr>
                <tr className="fixed"><td /><td className="q-code-cell">x-quiry-notification</td><td className="q-code-cell">알림 id <span className="q-chip">항상</span></td><td /></tr>
              </>} />
            </div>
            <div className="q-kvsec"><div className="q-sech"><h3>본문</h3></div>
              {s.method === "GET" ? <p className="q-muted">GET 은 본문을 보내지 않아요.</p> : (<>
                <div className="q-seg" role="radiogroup" aria-label="본문 형식">
                  {BODY_TYPES.map(([k, l]) => (
                    <label key={k} className={`q-sgi${s.body.type === k ? " on" : ""}`}><input type="radio" name="bt" checked={s.body.type === k} onChange={() => upBody({ type: k })} /> {l}</label>
                  ))}
                </div>
                {s.body.type === "form" && <KVTable rows={s.body.form} onChange={(form) => upBody({ form })} />}
                {(s.body.type === "json" || s.body.type === "raw") && (<>
                  <label className="sr-only" htmlFor="wh-body">본문</label>
                  <textarea id="wh-body" ref={bodyRef} className="q-textarea mono" style={{ minHeight: 232 }} value={s.body.type === "json" ? s.body.json : s.body.raw}
                    onChange={(e) => upBody(s.body.type === "json" ? { json: e.target.value } : { raw: e.target.value })} />
                </>)}
                {s.body.type === "raw" && <label className="q-frow"><span className="lbl">Content-Type</span><input className="q-input mono" value={s.body.content_type} onChange={(e) => upBody({ content_type: e.target.value })} style={{ maxWidth: 360 }} /></label>}
                {s.body.type !== "none" && (
                  <div className="q-vars" role="group" aria-label="변수 넣기">
                    <span className="q-muted">변수</span>
                    {VARS.map((v) => <button key={v} type="button" className="q-var" disabled={v.startsWith("contact.") && !s.include_contact} onClick={() => insertVar(v)}>{`{{${v}}}`}</button>)}
                  </div>
                )}
              </>)}
            </div>
          </>
        )}
      </section>

      <section className="q-sec">
        <div className="q-sech"><h2>미리 보기</h2>
          <span className="q-actions">
            {result && <span className={`q-chip dot ${result.ok ? "success" : "danger"}`} role="status">{result.text}</span>}
            <button type="button" className="q-btn outline xs" onClick={test} disabled={!id || busy} title={id ? undefined : "저장한 뒤에 시험 보낼 수 있어요"}>시험 보내기</button>
          </span>
        </div>
        {slack && <SlackPreview m={slack} />}
        {slack ? (
          <details className="q-details"><summary>보내는 내용(JSON)</summary><pre className="q-code" aria-live="polite">{preview}</pre></details>
        ) : <pre className="q-code" aria-live="polite">{preview}</pre>}
      </section>

      {id && !preset && (
        <section className="q-sec">
          <h2>서명</h2>
          <div className="q-frow"><span className="lbl">서명 비밀값</span>
            <span className="q-frow-ctl">
              <input className="q-input mono" value={secret ?? "whsec_••••••••••••••••••••"} readOnly style={{ maxWidth: 360 }} aria-label="서명 비밀값" />
              <button type="button" className="q-btn outline xs" onClick={reveal}>{secret === null ? "보기" : "숨기기"}</button>
              <button type="button" className="q-btn outline xs" onClick={rotate}>새로 발급</button>
            </span>
          </div>
        </section>
      )}

      {id && (
        <section className="q-sec">
          <h2>최근 전송</h2>
          <div className="q-table-wrap">
            <table className="q-table">
              <thead><tr><th>보낸 때</th><th>알림</th><th>결과</th><th>응답</th></tr></thead>
              <tbody>
                {deliveries.length === 0 && <tr><td colSpan={4} className="q-none">아직 보낸 알림이 없어요.</td></tr>}
                {deliveries.map((d) => (
                  <tr key={d.id}>
                    <td className="q-num">{when(d.created_at)}</td>
                    <td>{d.test ? "시험" : EVENT_LABEL[d.notifications?.type ?? ""] ?? "알림"}</td>
                    <td><span className={`q-chip dot ${d.status === "sent" ? "success" : "danger"}`}>{d.status === "sent" ? "보냄" : "실패"}</span></td>
                    <td className="q-num">{d.response_status ? `${d.response_status} · ${secs(d.duration_ms)}` : "응답 없음"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div className="q-actions" style={{ paddingTop: 24, borderTop: "var(--q-hair) solid var(--q-line)" }}>
        <button type="button" className="q-btn" onClick={save} disabled={busy}>저장</button>
        <Link className="q-btn outline" href={`/console/${ws}/settings/notifications`}>취소</Link>
      </div>
    </>
  );
}
