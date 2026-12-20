"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { t, type Locale } from "@/lib/i18n";
import LinkEditor, { type EditorLink } from "./LinkEditor";
import QrButton from "./QrButton";
import { deleteLinkAction, updateLinkAction } from "./actions";
import { copyText, toast } from "./ToastHost";
import LkIcon from "./LkIcon";

// 상세 화면 머리의 버튼(시안 LinkDetail): 복사, QR 코드, ...(고치기, 멈추기·다시 켜기, 지우기).
// 고치는 중에 저장하지 않은 바뀐 내용이 있으면 복사와 QR 을 숨긴다(시안 메모 n-link). 저장하면 다시 보인다.
export function DetailActions({ locale: L, ws, link, hash, short, status, qrLogo, manage, partner, suggestions }: {
  locale: Locale; ws: string; link: EditorLink; hash: string; short: string; status: "active" | "paused"; qrLogo: "workspace" | "none"; manage: boolean; partner: boolean; suggestions: Record<string, string[]>;
}) {
  const router = useRouter();
  const [edit, setEdit] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu && !confirm) return;
    const down = (e: PointerEvent) => { if (menu && box.current && !box.current.contains(e.target as Node)) setMenu(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setMenu(false); setConfirm(false); } };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", down); document.removeEventListener("keydown", esc); };
  }, [menu, confirm]);

  const toggle = async () => {
    setMenu(false); setBusy(true);
    const next = status === "paused" ? "active" : "paused";
    const r = await updateLinkAction(ws, link.id, { status: next });
    setBusy(false);
    if (!r.ok) { toast(t(L, "link.console.toast.fail")); return; }
    router.refresh();
    toast(t(L, next === "paused" ? "link.console.toast.paused" : "link.console.toast.resumed"));
  };
  const remove = async () => {
    setBusy(true);
    const r = await deleteLinkAction(ws, link.id);
    setBusy(false);
    if (!r.ok) { toast(t(L, "link.console.toast.fail")); return; }
    setConfirm(false);
    router.push(`/console/${ws}/links`);
    toast(t(L, "link.console.toast.deleted"));
  };

  return (
    <div className="lk-dacts" ref={box}>
      {!dirty && <>
        <button type="button" className="lk-btn outline" onClick={async () => toast(t(L, (await copyText(short)) ? "link.console.toast.copied" : "link.console.toast.copyFail"))}><LkIcon name="copy" />{t(L, "link.console.detail.copy")}</button>
        <QrButton locale={L} ws={ws} id={link.id} hash={hash} short={short} qrLogo={qrLogo} manage={manage} variant="detail" />
      </>}
      {manage && <>
        <button type="button" className="lk-btn ghost" aria-label={t(L, "link.console.detail.more")} title={t(L, "link.console.detail.more")} aria-haspopup="menu" aria-expanded={menu} disabled={busy} onClick={() => setMenu((o) => !o)}><LkIcon name="more" /></button>
        {menu && (
          <div className="lk-menu" role="menu">
            <button type="button" role="menuitem" onClick={() => { setMenu(false); setEdit(true); }}><LkIcon name="pencil" />{t(L, "link.console.detail.edit")}</button>
            <button type="button" role="menuitem" onClick={toggle}><LkIcon name={status === "paused" ? "play" : "pause"} />{t(L, status === "paused" ? "link.console.detail.resume" : "link.console.detail.pause")}</button>
            <button type="button" role="menuitem" className="dg" onClick={() => { setMenu(false); setConfirm(true); }}><LkIcon name="trash" />{t(L, "link.console.detail.delete")}</button>
          </div>
        )}
      </>}
      {edit && <LinkEditor locale={L} ws={ws} link={link} partner={partner} suggestions={suggestions} onDirty={setDirty} onClose={() => setEdit(false)} />}
      {confirm && <>
        <div className="lk-scrim" onClick={() => setConfirm(false)} />
        <div className="lk-confirm" role="alertdialog" aria-modal="true" aria-labelledby="lk-del-t" aria-describedby="lk-del-b">
          <h2 id="lk-del-t">{t(L, "link.console.detail.deleteTitle")}</h2>
          <p id="lk-del-b">{t(L, "link.console.detail.deleteBody")}</p>
          <div className="acts">
            <button type="button" className="lk-btn ghost" onClick={() => setConfirm(false)} autoFocus>{t(L, "link.console.editor.cancel")}</button>
            <button type="button" className="lk-btn danger-fill" disabled={busy} onClick={remove}>{t(L, "link.console.detail.delete")}</button>
          </div>
        </div>
      </>}
    </div>
  );
}

// 들어온 곳, 기기, 지역 카드: 머리의 두 탭으로 바꿔 본다
export type BrkRow = { label: string; n: number; w: number; icon?: "globe" | string };
export function BreakdownCard({ title, tabs, empty }: { title: string; tabs: { label: string; rows: BrkRow[] }[]; empty: string }) {
  const [i, setI] = useState(0);
  const rows = tabs[i].rows;
  return (
    <div className="lk-card"><h3>{title}
      <span className="lk-ctabs" role="tablist">{tabs.map((tb, j) => <button key={tb.label} type="button" role="tab" aria-selected={i === j} onClick={() => setI(j)}>{tb.label}</button>)}</span></h3>
      <div className="lk-brk" role="tabpanel">
        {rows.length ? rows.map((r, j) => (
          <div className="lk-br" key={j}>
            <span className="bar" style={{ "--w": `${r.w}%` } as React.CSSProperties}>
              {r.icon && <span className="lk-fav">{r.icon === "globe" ? <LkIcon name="globe" /> : <img src={r.icon} alt="" width={16} height={16} />}</span>}
              <span>{r.label}</span>
            </span>
            <b className="lk-num">{r.n}</b>
          </div>
        )) : <p className="none">{empty}</p>}
      </div>
    </div>
  );
}
