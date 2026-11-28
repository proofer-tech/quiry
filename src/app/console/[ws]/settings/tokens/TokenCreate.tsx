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
    <div className="qs-card">
      <h3>새 토큰</h3>
      {token ? (
        <>
          <div className="qs-warn">지금 복사해 두세요. 이 화면을 벗어나면 다시 볼 수 없습니다.</div>
          <code className="qs-code">{token}</code>
          <div className="qs-row">
            <button className="qs-btn" onClick={() => navigator.clipboard?.writeText(token)}>복사</button>
            <button className="qs-btn ghost" onClick={() => { setToken(null); setName(""); }}>닫기</button>
          </div>
        </>
      ) : (
        <>
          <div className="qs-field"><label>이름</label><input className="qs-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Claude MCP" maxLength={60} /></div>
          {areas.map((a) => (
            <div key={a}>
              <div className="qs-area">{perms.find((p) => p.area === a)?.areaLabel}</div>
              <div className="qs-checks">
                {perms.filter((p) => p.area === a).map((p) => (
                  <label key={p.key} className="qs-check"><input type="checkbox" checked={keys.includes(p.key)} onChange={() => toggle(p.key)} /><span>{p.description}<small>{p.key}</small></span></label>
                ))}
              </div>
            </div>
          ))}
          <div className="qs-row" style={{ marginTop: 14 }}>
            <button className="qs-btn" disabled={pending || !name.trim() || !keys.length} onClick={() => start(async () => {
              setErr(null);
              const r = await create(name, keys);
              if (r.token) setToken(r.token); else setErr(r.error ?? "만들지 못했습니다");
            })}>{pending ? "만드는 중" : "토큰 만들기"}</button>
            {err && <span className="qs-err">{err}</span>}
          </div>
          <p className="qs-desc" style={{ margin: "8px 0 0" }}>내가 가진 권한만 고를 수 있습니다.</p>
        </>
      )}
    </div>
  );
}
