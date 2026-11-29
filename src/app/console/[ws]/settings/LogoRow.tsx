"use client";
import { useState } from "react";
import { useConsoleAction } from "@/hooks/useConsoleAction";
import { t, type Locale } from "@/lib/i18n";

type R = { url?: string | null; error?: string };

// 테마 화면과 같은 theme.logo.light 값을 올리고 뺀다. 저장은 서버 액션이 바로 한다
// 사이트 기본 탭의 파비콘도 같은 줄을 쓴다: label, alt, hint, accept 로 문구와 형식을 바꾸고 favicon 이면 흰 칸 48px, readOnly 면 올리기와 빼기를 숨긴다
export default function LogoRow({ initial, letter, locale, setLogo, label, alt, hint, accept = "image/png,image/svg+xml,image/jpeg,image/webp", favicon, readOnly }: {
  initial: string | null; letter: string; locale: Locale; setLogo: (f: FormData) => Promise<R>;
  label?: string; alt?: string; hint?: string; accept?: string; favicon?: boolean; readOnly?: boolean;
}) {
  const [url, setUrl] = useState(initial);
  const { pending, error: err, run: act } = useConsoleAction();

  function run(f: FormData) {
    act(async () => {
      const r = await setLogo(f);
      if (r.error) throw new Error(r.error);
      setUrl(r.url ?? null);
    });
  }

  return (
    <div className="q-frow"><span className="lbl">{label ?? t(locale, "settings.general.logo")}</span>
      <span className="q-frow-ctl" style={{ gap: 12 }}>
        {url
          ? (favicon
            ? <span className="q-sitelogo" style={{ width: 48, height: 48, borderRadius: 12 }}><img src={url} alt={alt ?? ""} style={{ width: 32, height: 32 }} /></span>
            : <img src={url} alt={alt ?? t(locale, "settings.general.currentLogo")} style={{ height: 48, maxWidth: 160, objectFit: "contain" }} />)
          : <span className={favicon ? "q-sitelogo" : "q-wslogo"} style={favicon ? { width: 48, height: 48, borderRadius: 12, fontSize: 20 } : undefined} aria-hidden="true">{letter}</span>}
        {!readOnly && <><label className="q-btn outline" style={{ cursor: "pointer" }} aria-disabled={pending}>
          {t(locale, "settings.general.uploadFile")}
          <input type="file" className="sr-only" accept={accept} disabled={pending}
            onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (!file) return; const f = new FormData(); f.append("file", file); run(f); }} />
        </label>
        {url && <button type="button" className="q-btn ghost" disabled={pending} onClick={() => { const f = new FormData(); f.append("remove", "1"); run(f); }}>{t(locale, "settings.general.removeLogo")}</button>}</>}
        <span className="q-muted">{hint ?? t(locale, "settings.general.logoHint")}</span>
        {err && <span className="q-flash err" role="alert" style={{ margin: 0 }}>{err}</span>}
      </span>
    </div>
  );
}
