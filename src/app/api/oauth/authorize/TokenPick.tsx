"use client";

import { useState } from "react";

export type PickToken = { id: string; name: string; meta: string; perms: string[] };

// 동의 화면의 토큰 라디오 목록. 고른 행만 권한 이름 칩을 펼친다(시안 OAuthConsent).
export default function TokenPick({ tokens, initial, extra }: { tokens: PickToken[]; initial: string; extra: React.ReactNode }) {
  const [sel, setSel] = useState(initial);
  return (
    <ul className="tl">
      {tokens.map((k) => (
        <li key={k.id}>
          <label className={`tk${sel === k.id ? " on" : ""}`}>
            <input type="radio" name="api_token_id" value={k.id} checked={sel === k.id} onChange={() => setSel(k.id)} />
            <span className="nm">{k.name}</span>
            <span className="mt">{k.meta}</span>
            {sel === k.id && <span className="ps">{k.perms.map((p) => <span key={p}>{p}</span>)}</span>}
          </label>
        </li>
      ))}
      <li>{extra}</li>
    </ul>
  );
}
