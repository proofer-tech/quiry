"use client";
// 가져오기 공용 창의 틀(시안 ImportGuide). 고객, 약관과 동의, 문의, 설문, 발송의 가져오기가 같이 쓴다.
// 문구는 모두 props 로 받고 API 는 부르지 않는다. 색은 app 이 고른다(import.css)
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Popover } from "@/components/console/Popover";
import { fileProblem, type FileProblem } from "./file";
import "./import.css";

export type ImportApp = "lead" | "term" | "inbox" | "form" | "send";

const Svg = ({ d, width = 1.75, className = "ig-i" }: { d: string; width?: number; className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

// 모달 dialog 도 끝에서 Tab 을 누르면 창 밖(본문, 주소창)으로 나간다. 처음과 끝을 잇는다
function wrapTab(e: { shiftKey: boolean; preventDefault: () => void }, root: HTMLElement) {
  const all = [...root.querySelectorAll<HTMLElement>("button,a[href],input,select,textarea,[tabindex]")].filter((el) => el.tabIndex >= 0 && !el.matches(":disabled") && el.getClientRects().length);
  const edge = e.shiftKey ? all[0] : all[all.length - 1];
  if (all.length && document.activeElement === edge) { e.preventDefault(); all[e.shiftKey ? all.length - 1 : 0].focus(); }
}

// 창(1080x828, 머리 64px). 열려 있는 동안만 그린다. 초점 가두기는 모달 dialog 가 한다.
// Esc 와 닫기는 onClose 만 부른다: 닫을지(가져오는 중이면 물어보기)는 부르는 쪽이 정하고, 닫으려면 이 컴포넌트를 내린다.
// 내려가면 초점이 연 버튼으로 돌아간다. 연 버튼이 사라지는 자리(메뉴 항목)는 returnFocus 에 남아 있는 버튼을 준다
export function ImportWindow({ app, title, closeLabel, onClose, returnFocus, children }: {
  app: ImportApp; title: string; closeLabel: string; onClose: () => void; returnFocus?: RefObject<HTMLElement | null>; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const d = ref.current!, opener = document.activeElement as HTMLElement | null;
    d.showModal();
    return () => { d.close(); (returnFocus?.current ?? opener)?.focus(); };
  }, [returnFocus]);
  return (
    <dialog
      ref={ref} className="ig ig-win" data-app={app} aria-labelledby="ig-title"
      onKeyDown={(e) => {
        if (e.key === "Escape") { e.preventDefault(); close.current(); }
        if (e.key === "Tab") wrapTab(e, e.currentTarget);
      }}
      onCancel={(e) => { e.preventDefault(); close.current(); }}
      // 브라우저는 Esc 를 거듭 누르면 cancel 을 막아도 닫는다. 다시 열고 닫을지는 onClose 에 맡긴다
      onClose={(e) => { if (!e.currentTarget.open && e.currentTarget.isConnected) { e.currentTarget.showModal(); close.current(); } }}
      // 놓는 자리 밖에 파일을 놓아도 브라우저가 파일을 열지 않게 한다
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => e.preventDefault()}
    >
      <header className="ig-top">
        <h2 id="ig-title">{title}</h2>
        <button type="button" className="ig-x" aria-label={closeLabel} onClick={onClose}><Svg d="M6 6l12 12M18 6 6 18" /></button>
      </header>
      {children}
    </dialog>
  );
}

// 파일 단계. onFile 은 파일을 올리고, 읽지 못하면 서버의 오류 코드(empty, missingColumn, tooManyRows, too_large 등)를 돌려준다.
// {message} 를 돌려주면 그 문장을 그대로 적는다. 그동안 labels.reading 이 보이고, 오류는 창을 닫지 않고 놓는 자리 아래에 적는다
export type FileStepLabels = { drop: string; hint: string; template: string; pick: string; reading: string; errors: Record<FileProblem | "tooManyRows" | "missingColumn" | "failed", string> };
// notice: 파일을 다시 올려야 하는 이유(파일 단계로 돌려보낸 쪽이 준다)
export function ImportFileStep({ labels: L, templateHref, notice, onFile }: { labels: FileStepLabels; templateHref?: string; notice?: string | null; onFile: (file: File) => Promise<string | { message: string } | null | void> }) {
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errors = L.errors as Record<string, string | undefined>;
  async function take(file: File | undefined) {
    if (!file || reading) return;
    setError(null);
    setReading(true);
    try {
      const code = (await fileProblem(file)) ?? (await onFile(file));
      if (code) setError(typeof code === "object" ? code.message : errors[code === "too_large" ? "tooLarge" : code] ?? L.errors.failed);
    } catch { setError(L.errors.failed); } finally {
      setReading(false);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <div
      className="ig-file"
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); }}
    >
      <div className="ig-drop" data-over={over || undefined}>
        <Svg className="" width={1.5} d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M12 18v-6M9 15l3-3 3 3" />
        <p>{L.drop}</p>
        <div className="ig-hint">{L.hint}</div>
        <div className="ig-row">
          {templateHref && <a className="ig-btn line" href={templateHref}>{L.template}</a>}
          <button type="button" className="ig-btn" aria-disabled={reading || undefined} onClick={() => !reading && input.current?.click()}>{L.pick}</button>
        </div>
        <div className="ig-read" role="status">{reading ? L.reading : ""}</div>
      </div>
      {(error || (!reading && notice)) && <p className="ig-err" role="alert">{error || notice}</p>}
      <input ref={input} type="file" accept=".csv,text/csv" hidden onChange={(e) => take(e.target.files?.[0])} />
    </div>
  );
}

// 질문 단계의 칸: 왼쪽(children), 오른쪽 372px(right, 바뀌면 스크린 리더가 읽는다), 오른쪽 아래(foot). 좁으면 차례로 쌓이고 foot 은 아래에 붙는다
export function ImportColumns({ children, rightLabel, right, foot }: { children: ReactNode; rightLabel: string; right: ReactNode; foot: ReactNode }) {
  return (
    <div className="ig-body">
      <div className="ig-l">{children}</div>
      <aside className="ig-r" aria-label={rightLabel} aria-live="polite">{right}</aside>
      <div className="ig-foot">{foot}</div>
    </div>
  );
}

// 큰 숫자와 숫자 줄. 보이지 않을 줄은 부르는 쪽이 뺀다. children 은 숫자 줄 뒤에 붙는 줄(ImportSkipped)
export function ImportNumbers({ caption, value, rows, children }: { caption: string; value: string; rows: { k: string; v: ReactNode }[]; children?: ReactNode }) {
  return (
    <>
      <span className="ig-cap">{caption}</span>
      <span className="ig-big">{value}</span>
      <dl className="ig-dl">
        {rows.map((r) => <div key={r.k}><dt>{r.k}</dt><dd>{r.v}</dd></div>)}
        {children}
      </dl>
    </>
  );
}

// "건너뛰는 줄  3줄 [보기]". 펼치면 lines 를 보이고 more("외 27줄"), download 를 덧붙인다. ImportNumbers 안에 넣는다
export function ImportSkipped({ label, count, lines, more, openText, closeText, download }: {
  label: string; count: string; lines: string[]; more?: string; openText: string; closeText: string; download?: { href: string; label: string };
}) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <dt>{label}</dt>
      <dd>{count} <button type="button" className="ig-lk" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? closeText : openText}</button></dd>
      {open && (
        <dd className="ig-skip">
          {lines.map((l, i) => <span key={i}>{l}</span>)}
          {more && <span>{more}</span>}
          {download && <a className="ig-lk" href={download.href} download>{download.label}</a>}
        </dd>
      )}
    </div>
  );
}

// 아래 문구와 큰 버튼. progress 가 있으면 버튼 자리에 문구와 막대가 나온다. children 은 버튼 아래(이어서 가져오기 같은 것)
export function ImportFoot({ note, button, progress, children }: {
  note?: ReactNode; button?: { label: string; disabled?: boolean; onClick: () => void };
  progress?: { text: string; label: string; done: number; total: number } | null; children?: ReactNode;
}) {
  const pct = progress ? Math.round((progress.done / Math.max(progress.total, 1)) * 100) : 0;
  return (
    <>
      {progress ? (
        <>
          <p>{progress.text}</p>
          <div className="ig-bar" role="progressbar" aria-label={progress.label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-valuetext={progress.text}><span style={{ width: `${pct}%` }} /></div>
        </>
      ) : (
        <>
          {note && <p>{note}</p>}
          {button && <button type="button" className="ig-btn big" disabled={button.disabled} onClick={button.onClick}>{button.label}</button>}
        </>
      )}
      {children}
    </>
  );
}

// 가져오는 중에 닫으면 묻는 칸. ImportFoot 의 children 으로 넣는다. data-first 는 뜰 때 초점을 받을 버튼이다
export function ImportStop({ ask, stop, go, onStop, onGo }: { ask: string; stop: string; go: string; onStop: () => void; onGo: () => void }) {
  return (
    <div className="ig-stop" role="group" aria-label={ask}>
      <p role="alert">{ask}</p>
      <div className="ig-row">
        <button type="button" className="ig-btn line" onClick={onStop}>{stop}</button>
        <button type="button" className="ig-btn" data-first onClick={onGo}>{go}</button>
      </div>
    </div>
  );
}

// 아래 가운데 토스트. 창 밖(목록, 설정)에서도 쓴다
export function ImportToast({ app, text, actions }: { app: ImportApp; text: string; actions: { label: string; onClick: () => void; line?: boolean }[] }) {
  return (
    <div className="ig ig-toast" data-app={app} role="status">
      <span>{text}</span>
      {actions.map((a) => <button key={a.label} type="button" className={a.line ? "ig-btn line" : "ig-lk"} onClick={a.onClick}>{a.label}</button>)}
    </div>
  );
}

// 목록 머리의 더 보기. children 은 메뉴 버튼들(누르면 닫힌다). button 은 창이 닫힌 뒤 초점을 돌려받을 자리다
export function ImportMore({ app, label, button, children }: { app: ImportApp; label: string; button?: RefObject<HTMLElement | null>; children: ReactNode }) {
  return (
    <div className="ig" data-app={app}>
      <Popover className="ig-pop" summary={
        <summary ref={button} className="ig-more" aria-label={label} title={label}>
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></svg>
        </summary>
      }>
        <div className="ig-menu">{children}</div>
      </Popover>
    </div>
  );
}

// 목록이 비었을 때의 그림, 제목, 설명. children 은 여는 버튼(className="ig-btn")
export function ImportEmpty({ app, title, sub, children }: { app: ImportApp; title: string; sub: string; children?: ReactNode }) {
  const stickers = [["fox", "#FCD3AE", -6, 92, 112, 0], ["penguin", "#FCE7A1", 4, 200, 142, 0.18], ["panda", "#C6E6CD", -4, 306, 104, 0.36]] as const;
  return (
    <div className="ig ig-empty" data-app={app}>
      <div className="ig-scn" aria-hidden="true">
        <svg viewBox="0 0 480 240">
          <path className="ig-draw" pathLength={1} d="M -12 168 C 24 84 58 84 92 112 S 156 176 200 142 S 258 66 306 104 S 372 150 404 116" stroke="var(--igp)" strokeWidth="10" strokeLinecap="round" fill="none" />
          <g className="ig-bow">
            <path d="M400 124 l-14 34 M408 124 l16 32" stroke="var(--igp)" strokeWidth="9" strokeLinecap="round" fill="none" />
            <path d="M404 114 C 374 78 354 116 392 122 Z M404 114 C 434 78 454 116 416 122 Z" fill="var(--igp)" stroke="var(--igp)" strokeWidth="6" strokeLinejoin="round" />
            <circle cx="404" cy="117" r="10" fill="var(--igh)" />
          </g>
        </svg>
        {stickers.map(([animal, bg, rot, x, y, delay]) => (
          <div key={animal} className="ig-stk" style={{ left: `${(x / 480) * 100}%`, top: `${(y / 240) * 100}%`, background: bg, rotate: `${rot}deg`, animationDelay: `${delay}s,${1.2 + delay}s` }}>
            <img src={`/avatars/${animal}.webp`} alt="" />
          </div>
        ))}
      </div>
      <b>{title}</b>
      <p>{sub}</p>
      {children}
    </div>
  );
}
