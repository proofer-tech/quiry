"use client";
import { useState, useTransition } from "react";

type R = { url?: string | null; error?: string };

// 테마 화면과 같은 theme.logo.light 값을 올리고 뺀다. 저장은 서버 액션이 바로 한다
export default function LogoRow({ initial, letter, setLogo }: { initial: string | null; letter: string; setLogo: (f: FormData) => Promise<R> }) {
  const [url, setUrl] = useState(initial);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function run(f: FormData) {
    setErr(null);
    start(async () => {
      const r = await setLogo(f);
      if (r.error) setErr(r.error); else setUrl(r.url ?? null);
    });
  }

  return (
    <div className="q-frow"><span className="lbl">로고</span>
      <span className="q-frow-ctl" style={{ gap: 12 }}>
        {url
          ? <img src={url} alt="현재 로고" style={{ height: 48, maxWidth: 160, objectFit: "contain" }} />
          : <span className="q-wslogo" aria-hidden="true">{letter}</span>}
        <label className="q-btn outline" style={{ cursor: "pointer" }} aria-disabled={pending}>
          파일 올리기
          <input type="file" className="sr-only" accept="image/png,image/svg+xml,image/jpeg,image/webp" disabled={pending}
            onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (!file) return; const f = new FormData(); f.append("file", file); run(f); }} />
        </label>
        {url && <button type="button" className="q-btn ghost" disabled={pending} onClick={() => { const f = new FormData(); f.append("remove", "1"); run(f); }}>빼기</button>}
        <span className="q-muted">png, svg, jpg, webp · 800KB 이하</span>
        {err && <span className="q-flash err" role="alert" style={{ margin: 0 }}>{err}</span>}
      </span>
    </div>
  );
}
