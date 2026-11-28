"use client";

import { useState, useTransition } from "react";

type P = { key: string; area: string; areaLabel: string; description: string };

// 토큰은 만든 직후 한 번만 보여 준다(서버에는 sha256 해시만 저장)
export default function TokenCreate({ create, perms }: { create: (name: string, keys: string[]) => Promise<{ token?: string; error?: string }>; perms: P[] }) {
  const [name, setName] = useState("");
  const [keys, setKeys] = useState<string[]>(["conversation.read.all"].filter((k) => perms.some((p) => p.key === k)));
  const [token, setToken] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const areas = [...new Set(perms.map((p) => p.area))];
  const toggle = (k: string) => setKeys((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]));

  return (
    <section className="q-sec">
      <h2>새 토큰</h2>
      {token ? (
        <>
          <p className="q-note warn" role="status">지금 복사해 두세요. 이 화면을 벗어나면 다시 볼 수 없습니다.</p>
          <code className="q-code">{token}</code>
          <div className="q-actions">
            <button className="q-btn" onClick={() => navigator.clipboard?.writeText(token)}>복사</button>
            <button className="q-btn outline" onClick={() => { setToken(null); setName(""); }}>닫기</button>
          </div>
        </>
      ) : (
        <>
          <label className="q-frow"><span className="lbl">이름</span><input className="q-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Claude MCP" maxLength={60} /></label>
          <div className="q-checks">
            {areas.map((a) => {
              const ps = perms.filter((p) => p.area === a);
              return (
                <fieldset key={a} className="q-fieldset">
                  <legend>{ps[0]?.areaLabel} <span>{ps.filter((p) => keys.includes(p.key)).length}/{ps.length}</span></legend>
                  {ps.map((p) => (
                    <label key={p.key} className="q-check perm"><input type="checkbox" checked={keys.includes(p.key)} onChange={() => toggle(p.key)} /><span className="q-check-text"><span>{p.description}</span><code>{p.key}</code></span></label>
                  ))}
                </fieldset>
              );
            })}
          </div>
          <div className="q-actions">
            <button className="q-btn" disabled={pending || !name.trim() || !keys.length} aria-busy={pending} onClick={() => start(async () => {
              setErr(null);
              const r = await create(name, keys);
              if (r.token) setToken(r.token); else setErr(r.error ?? "만들지 못했습니다");
            })}>{pending ? "만드는 중" : "토큰 만들기"}</button>
            {err ? <span className="q-err" role="alert">{err}</span> : <span className="q-muted">내가 가진 권한만 고를 수 있습니다.</span>}
          </div>
        </>
      )}
    </section>
  );
}
