"use client";

import { useState, useTransition } from "react";
import { PERM_HINT } from "@/lib/permission-hints";

type P = { key: string; area: string; areaLabel: string; description: string };

// 토큰은 만든 직후 한 번만 보여 준다(서버에는 sha256 해시만 저장)
export default function TokenCreate({ create, perms }: { create: (name: string, keys: string[]) => Promise<{ token?: string; error?: string }>; perms: P[] }) {
  const [name, setName] = useState("");
  const [keys, setKeys] = useState<string[]>(["conversation.read.all"].filter((k) => perms.some((p) => p.key === k)));
  const [token, setToken] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ORDER = ["conversation", "contact", "widget", "theme", "notification", "member", "workspace"];
  const rank = (a: string) => (ORDER.includes(a) ? ORDER.indexOf(a) : ORDER.length);
  const areas = [...new Set(perms.map((p) => p.area))].sort((a, b) => rank(a) - rank(b));
  const toggle = (k: string) => setKeys((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]));

  return (
    <section className="q-sec">
      <h2>새 토큰</h2>
      {token ? (
        <>
          <p className="q-note warn" role="status">지금 복사해 두세요. 이 화면을 벗어나면 다시 볼 수 없어요.</p>
          <code className="q-code">{token}</code>
          <div className="q-actions">
            <button className="q-btn" onClick={() => navigator.clipboard?.writeText(token)}>복사</button>
            <button className="q-btn outline" onClick={() => { setToken(null); setName(""); }}>닫기</button>
          </div>
        </>
      ) : (
        <>
          <label className="q-frow"><span className="lbl">이름</span><input className="q-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Claude MCP" maxLength={60} style={{ maxWidth: 400 }} /></label>
          <div className="q-field"><span className="lbl" style={{ color: "var(--q-ink-sub)" }}>권한</span>
            <div className="q-plist">
              {areas.map((a) => {
                const ps = perms.filter((p) => p.area === a);
                return (
                  <fieldset key={a} className="q-prow">
                    <legend className="sr-only">{ps[0]?.areaLabel}</legend>
                    <span className="q-plbl" aria-hidden="true">{ps[0]?.areaLabel} <span className="q-num">{ps.filter((p) => keys.includes(p.key)).length}/{ps.length}</span></span>
                    <span className="q-frow-ctl">
                      {ps.map((p) => <label key={p.key} className="q-check tipw"><input type="checkbox" checked={keys.includes(p.key)} onChange={() => toggle(p.key)} aria-describedby={`tip-${p.key}`} /> {p.description}{PERM_HINT[p.key] && <span className="tip" role="tooltip" id={`tip-${p.key}`}>{PERM_HINT[p.key]}</span>}</label>)}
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
              if (r.token) setToken(r.token); else setErr(r.error ?? "만들지 못했어요. 다시 시도해 주세요.");
            })}>{pending ? "만드는 중" : "토큰 만들기"}</button>
            <span className="q-muted q-num">{perms.length}개 중 {keys.length}개</span>
            {err ? <span className="q-err" role="alert">{err}</span> : null}
          </div>
        </>
      )}
    </section>
  );
}

export function CopyCmd({ text }: { text: string }) {
  return (
    <button type="button" className="q-btn outline xs" onClick={() => navigator.clipboard?.writeText(text)}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" /></svg>명령 복사
    </button>
  );
}
