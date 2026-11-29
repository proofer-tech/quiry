"use client";

import { useState, useTransition } from "react";
import { t, type Locale } from "@/lib/i18n";
import { useCopy } from "@/hooks/useCopy";

type P = { key: string; area: string; areaLabel: string; description: string; hint: string | null };

// 토큰은 만든 직후 한 번만 보여 준다(서버에는 sha256 해시만 저장)
export default function TokenCreate({ create, perms, locale }: { create: (name: string, keys: string[]) => Promise<{ token?: string; error?: string }>; perms: P[]; locale: Locale }) {
  const T = (key: string, vars?: Record<string, string | number>) => t(locale, key, vars);
  const [name, setName] = useState("");
  const [keys, setKeys] = useState<string[]>(["conversation.read.all"].filter((k) => perms.some((p) => p.key === k)));
  const [token, setToken] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const { copied, copy } = useCopy();
  const ORDER = ["conversation", "contact", "widget", "theme", "notification", "member", "workspace"];
  const rank = (a: string) => (ORDER.includes(a) ? ORDER.indexOf(a) : ORDER.length);
  const areas = [...new Set(perms.map((p) => p.area))].sort((a, b) => rank(a) - rank(b));
  const toggle = (k: string) => setKeys((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]));

  return (
    <section className="q-sec">
      <h2>{T("settings.tokens.new")}</h2>
      {token ? (
        <>
          <p className="q-note warn" role="status">{T("settings.tokens.copyNow")}</p>
          <code className="q-code">{token}</code>
          <div className="q-actions">
            <button className="q-btn" onClick={() => copy(token)}>{copied !== null ? T("common.copied") : T("common.copy")}</button>
            <button className="q-btn outline" onClick={() => { setToken(null); setName(""); }}>{T("common.close")}</button>
          </div>
        </>
      ) : (
        <>
          <label className="q-frow"><span className="lbl">{T("common.name")}</span><input className="q-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Claude MCP" maxLength={60} style={{ maxWidth: 400 }} /></label>
          <div className="q-field"><span className="lbl" style={{ color: "var(--q-ink-sub)" }}>{T("settings.tokens.permissions")}</span>
            <div className="q-plist">
              {areas.map((a) => {
                const ps = perms.filter((p) => p.area === a);
                return (
                  <fieldset key={a} className="q-prow">
                    <legend className="sr-only">{ps[0]?.areaLabel}</legend>
                    <span className="q-plbl" aria-hidden="true">{ps[0]?.areaLabel} <span className="q-num">{ps.filter((p) => keys.includes(p.key)).length}/{ps.length}</span></span>
                    <span className="q-frow-ctl">
                      {ps.map((p) => <label key={p.key} className="q-check tipw"><input type="checkbox" checked={keys.includes(p.key)} onChange={() => toggle(p.key)} aria-describedby={`tip-${p.key}`} /> {p.description}{p.hint && <span className="tip" role="tooltip" id={`tip-${p.key}`}>{p.hint}</span>}</label>)}
                    </span>
                  </fieldset>
                );
              })}
            </div>
          </div>
          <div className="q-actions">
            <button className="q-btn" disabled={pending || !name.trim() || !keys.length} aria-busy={pending} onClick={() => start(async () => {
              setErr(null);
              const r = await create(name, keys);
              if (r.token) setToken(r.token); else setErr(r.error ?? T("settings.tokens.createFailed"));
            })}>{pending ? T("settings.tokens.creating") : T("settings.tokens.create")}</button>
            <span className="q-muted q-num">{T("settings.tokens.selectedCount", { total: perms.length, count: keys.length })}</span>
            {err ? <span className="q-err" role="alert">{err}</span> : null}
          </div>
        </>
      )}
    </section>
  );
}

export function CopyCmd({ text, label, copiedLabel }: { text: string; label: string; copiedLabel?: string }) {
  const { copied, copy } = useCopy();
  return (
    <button type="button" className="q-btn outline xs" onClick={() => copy(text)}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" /></svg>{copied !== null && copiedLabel ? copiedLabel : label}
    </button>
  );
}

// 사전 등록 OAuth 클라이언트: client_id 와 시크릿은 만든 직후 한 번만 보여 준다(시크릿은 sha256 해시만 저장)
export function OAuthClientCreate({ create, locale }: { create: (name: string, secret: boolean) => Promise<{ clientId?: string; secret?: string; error?: string }>; locale: Locale }) {
  const T = (key: string, vars?: Record<string, string | number>) => t(locale, key, vars);
  const [name, setName] = useState("");
  const [withSecret, setWithSecret] = useState(true);
  const [res, setRes] = useState<{ clientId: string; secret?: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const { copied, copy } = useCopy();
  return (
    <section className="q-sec">
      <h2>{T("settings.tokens.oauthClientNew")}</h2>
      {res ? (
        <>
          {res.secret && <p className="q-note warn" role="status">{T("settings.tokens.copyNow")}</p>}
          <span className="lbl">{T("settings.tokens.oauthClientId")}</span>
          <code className="q-code">{res.clientId}</code>
          {res.secret && <><span className="lbl">{T("settings.tokens.oauthClientSecret")}</span><code className="q-code">{res.secret}</code></>}
          <div className="q-actions">
            <button className="q-btn" onClick={() => copy(res.clientId, "id")}>{copied === "id" ? T("common.copied") : T("settings.tokens.oauthCopyId")}</button>
            {res.secret && <button className="q-btn" onClick={() => copy(res.secret!, "secret")}>{copied === "secret" ? T("common.copied") : T("settings.tokens.oauthCopySecret")}</button>}
            <button className="q-btn outline" onClick={() => { setRes(null); setName(""); }}>{T("common.close")}</button>
          </div>
        </>
      ) : (
        <>
          <label className="q-frow"><span className="lbl">{T("common.name")}</span><input className="q-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Claude" maxLength={60} style={{ maxWidth: 400 }} /></label>
          <label className="q-check"><input type="checkbox" checked={withSecret} onChange={() => setWithSecret(!withSecret)} /> {T("settings.tokens.oauthWithSecret")}</label>
          <div className="q-actions">
            <button className="q-btn" disabled={pending || !name.trim()} aria-busy={pending} onClick={() => start(async () => {
              setErr(null);
              const r = await create(name, withSecret);
              if (r.clientId) setRes({ clientId: r.clientId, secret: r.secret }); else setErr(r.error ?? T("settings.tokens.createFailed"));
            })}>{pending ? T("settings.tokens.creating") : T("settings.tokens.create")}</button>
            {err ? <span className="q-err" role="alert">{err}</span> : null}
          </div>
        </>
      )}
    </section>
  );
}
