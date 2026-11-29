"use client";
import { useState } from "react";
import { useCopy } from "@/hooks/useCopy";
import { t, type Locale } from "@/lib/i18n";

// 문의 페이지 주소 입력 줄: 복사와 QR 은 저장된 주소(slug)를 쓴다. QR 은 누를 때 그리므로 코드가 처음엔 안 실린다.
export default function PageAddress({ slug, origin, locale, disabled }: { slug: string; origin: string; locale: Locale; disabled: boolean }) {
  const { copied, copy } = useCopy();
  const [qr, setQr] = useState<string | null>(null);
  const host = origin.replace(/^https?:\/\//, "");
  const url = `${origin}/c/${slug}`;
  const showQr = async () => {
    if (qr) return setQr(null);
    const { toDataURL } = await import("qrcode");
    setQr(await toDataURL(url, { margin: 1, width: 176 }));
  };
  return (
    <>
      <div className="q-frow-ctl" style={{ flexWrap: "nowrap" }}>
        <div style={{ display: "flex", alignItems: "center", flex: 1, minWidth: 0, height: 40, border: "1px solid var(--q-line-input)", borderRadius: 8, background: "var(--q-surface)", overflow: "hidden" }}>
          <span className="q-code" style={{ padding: "0 0 0 12px", border: 0, background: "transparent", color: "var(--q-ink-sub)", whiteSpace: "nowrap" }}>{host}/c/</span>
          <input id="cp-slug" name="page_slug" className="q-input mono" defaultValue={slug} disabled={disabled} maxLength={40} autoCapitalize="none" autoCorrect="off" spellCheck={false} style={{ flex: 1, minWidth: 0, height: 38, paddingLeft: 0, border: 0, fontSize: 16 }} />
        </div>
        {slug && <button type="button" className="q-btn outline" onClick={() => copy(url)}><span aria-live="polite">{copied !== null ? t(locale, "common.copied") : t(locale, "common.copy")}</span></button>}
        {slug && <button type="button" className="q-btn outline" aria-expanded={!!qr} onClick={showQr}>{t(locale, "settings.widgets.qr")}</button>}
      </div>
      {qr && (
        <div style={{ marginTop: 12 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} width={176} height={176} alt={t(locale, "settings.widgets.qrAlt", { url })} style={{ display: "block", border: "1px solid var(--q-line)", borderRadius: 8 }} />
          <a className="q-link" href={qr} download={`quiry-${slug}.png`}>{t(locale, "settings.widgets.qrSave")}</a>
        </div>
      )}
    </>
  );
}
