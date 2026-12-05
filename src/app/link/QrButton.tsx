"use client";
import { useEffect, useRef, useState } from "react";
import { t, type Locale } from "@/lib/i18n";
import { updateLinkAction } from "./actions";
import { toast } from "./ToastHost";
import LkIcon from "./LkIcon";

// QR 코드 버튼과 팝오버(시안 LinkQr). 그림은 서버(/api/link/qr)가 그린다.
// 그림을 누르면 PNG 를 클립보드에 복사하고, 브라우저가 이미지 복사를 막으면 PNG 를 내려받는다.
// 가운데(워크스페이스 로고, 없음)는 링크의 qr_logo 로 저장한다(링크 관리 권한이 있을 때만 바꿀 수 있다)
export default function QrButton({ locale: L, ws, id, hash, short, qrLogo, manage, variant }: {
  locale: Locale; ws: string; id: string; hash: string; short: string; qrLogo: "workspace" | "none"; manage: boolean; variant: "detail" | "row";
}) {
  const [open, setOpen] = useState(false);
  const [logo, setLogo] = useState(qrLogo);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", down); document.removeEventListener("keydown", esc); };
  }, [open]);

  const src = (fmt: "png" | "svg", dl = false) => `/api/link/qr?${new URLSearchParams({ ws, id, fmt, v: logo, ...(dl ? { dl: "1" } : {}) })}`;
  const download = () => { const a = document.createElement("a"); a.href = src("png", true); a.download = `quiry-link-${hash}.png`; document.body.appendChild(a); a.click(); a.remove(); };
  const copyImage = async () => {
    try {
      // 사용자 누름 안에서 바로 write 를 불러야 Safari 도 받는다(그림은 Promise 로 넘긴다)
      const blob = fetch(src("png")).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.blob(); });
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      toast(t(L, "link.console.toast.qrCopied"));
    } catch {
      download();
      toast(t(L, "link.console.toast.qrDownloaded"));
    }
  };
  const pick = async (v: "workspace" | "none") => {
    if (v === logo || !manage || busy) return;
    const prev = logo;
    setLogo(v); setBusy(true);
    const r = await updateLinkAction(ws, id, { qr_logo: v });
    setBusy(false);
    if (!r.ok) { setLogo(prev); toast(t(L, "link.console.toast.fail")); }
  };
  const holds = `${short.replace(/^https?:\/\//, "")}?q=1`;

  return (
    <div ref={box} className="lk-qrw">
      {variant === "detail"
        ? <button type="button" className="lk-btn outline" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((o) => !o)}><LkIcon name="qr" />{t(L, "link.console.detail.qr")}</button>
        : <button type="button" className="lk-ib" aria-label={t(L, "link.console.list.qr")} title={t(L, "link.console.list.qr")} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((o) => !o)}><LkIcon name="qr" /></button>}
      {open && (
        <div className={`lk-pop${variant === "row" ? " in-row" : ""}`} role="dialog" aria-label={t(L, "link.console.qr.dialog")}>
          <div className="lk-pop-b">
            <button type="button" className="lk-qrbox" aria-label={t(L, "link.console.qr.copy")} title={t(L, "link.console.qr.copyTitle")} onClick={copyImage}>
              <img src={`${src("svg")}&view=1`} alt="" width={196} height={196} />
              <span className="qcp"><LkIcon name="copy" />{t(L, "link.console.qr.copyChip")}</span>
            </button>
            <div className="lk-seg" role="group" aria-label={t(L, "link.console.qr.center")}>
              <button type="button" aria-pressed={logo === "workspace"} disabled={!manage || busy} onClick={() => pick("workspace")}>{t(L, "link.console.qr.logo")}</button>
              <button type="button" aria-pressed={logo === "none"} disabled={!manage || busy} onClick={() => pick("none")}>{t(L, "link.console.qr.none")}</button>
            </div>
            <div className="lk-kv2w">
              <div className="lk-kv2"><span>{t(L, "link.console.qr.holds")}</span><span className="lk-num">{holds}</span></div>
              <div className="lk-kv2"><span>{t(L, "link.console.qr.scan")}</span><span>{t(L, "link.console.qr.scanValue")}</span></div>
            </div>
            <div className="lk-pop-dl">
              <a className="lk-btn outline" href={src("png", true)} download={`quiry-link-${hash}.png`}><LkIcon name="download" />{t(L, "link.console.qr.png")}</a>
              <a className="lk-btn outline" href={src("svg", true)} download={`quiry-link-${hash}.svg`}><LkIcon name="download" />{t(L, "link.console.qr.svg")}</a>
            </div>
            <p className="lk-pop-note">{t(L, "link.console.qr.note")}</p>
          </div>
        </div>
      )}
    </div>
  );
}
