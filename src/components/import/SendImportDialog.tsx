"use client";
// 지난 발송을 가져오는 창(시안 ImportPlace 의 at send). 파일 -> 확인 -> 가져오기를 끝내고 창을 닫는다.
// 무엇을 넣고 건너뛰는지는 서버가 정한다(docs/import.md 5절)
import { useEffect, useRef, useState, type RefObject } from "react";
import { ImportColumns, ImportFileStep, ImportFoot, ImportNumbers, ImportSkipped, ImportWindow, type FileStepLabels } from "./ImportWindow";
import { gzip } from "./file";

export type SendImportLabels = {
  locale: string; title: string; close: string; file: FileStepLabels;
} & Record<"after" | "look" | "subject" | "date" | "recipients" | "openRate" | "clickRate" | "people" | "cap" | "count" | "period" | "avg" | "existing" | "existingValue" | "skipped" | "lines" | "line" | "more" | "open" | "closeSkips" | "download" | "quiet" | "nothing" | "go" | "going" | "retry" | "otherFile" | "planGone" | "forbidden" | "failed", string>;

// 끝난 가져오기: 부모가 목록을 새로 읽고 토스트를 띄운다. sends 는 새로 넣은 발송 수
export type SendImportDone = { import_id: string; sends: number };

// 서버의 sendView(src/lib/import.ts)
type View = {
  token: string; count: number; existing: number; period: string | null; avg_open_rate: number | null; skipped: number;
  preview: { row: number; subject: string; date: string; recipients: number | null; open_rate: number | null; click_rate: number | null }[];
  skips: { row: number; reason: string }[];
};

const SHOWN = 5;

// onClose: 창을 내린다. 가져오기를 끝냈으면 결과를 준다. 가져오는 동안에는 닫지 않는다(한 번의 요청이라 곧 끝난다)
export function SendImportDialog({ ws, labels: L, returnFocus, onClose }: {
  ws: string; labels: SendImportLabels; returnFocus?: RefObject<HTMLElement | null>; onClose: (done?: SendImportDone) => void;
}) {
  const base = `/api/console/${ws}/import`;
  const [view, setView] = useState<View | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; gone?: boolean } | null>(null);
  const look = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (view) look.current?.focus(); }, [view]); // 누른 버튼이 사라져도 초점이 창 안에 남는다

  const n = (s: string, v: number) => s.replace("{n}", v.toLocaleString(L.locale));
  const post = (action: string, data: unknown) => fetch(`${base}?action=${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
  const drop = () => { if (view) void post("cancel", { token: view.token }).catch(() => {}); };

  async function upload(file: File) {
    const { body, gz } = await gzip(await file.arrayBuffer());
    const r = await fetch(`${base}?${new URLSearchParams({ action: "preview", kind: "sends", name: file.name })}`, { method: "POST", body, headers: gz ? { "x-gzip": "1" } : {} });
    const j = await r.json();
    if (!r.ok) return (j.error as string) ?? "failed";
    setError(null); setView(j as View);
  }
  async function run() {
    if (!view || busy) return;
    setBusy(true); setError(null);
    // 응답을 못 받고 다시 눌러도 서버는 한 번만 넣는다
    const r = await post("apply", { token: view.token }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { import_id?: string | null; saved?: number; error?: string } | null;
    if (r?.ok && j) return onClose(j.import_id ? { import_id: j.import_id, sends: j.saved ?? 0 } : undefined);
    setBusy(false);
    const gone = j?.error === "plan_gone";
    setError({ gone, text: gone ? L.planGone : j?.error === "forbidden" ? L.forbidden : L.failed });
  }
  const close = () => { if (!busy) { drop(); onClose(); } };
  const otherFile = () => { drop(); setView(null); setError(null); };

  const rate = (v: number | null) => (v === null ? "-" : `${v.toLocaleString(L.locale)}%`);
  const date = (d: string) => L.locale === "ko-KR"
    ? `${d.slice(0, 4)}. ${Number(d.slice(5, 7))}. ${Number(d.slice(8, 10))}.`
    : new Date(`${d}T00:00:00Z`).toLocaleDateString(L.locale, { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });

  return (
    <ImportWindow app="send" title={L.title} closeLabel={L.close} onClose={close} returnFocus={returnFocus}>
      {!view ? (
        <ImportFileStep labels={L.file} templateHref={`${base}?template=sends`} onFile={upload} />
      ) : (
        <ImportColumns
          rightLabel={L.after}
          right={
            <ImportNumbers caption={L.cap} value={n(L.count, view.count)} rows={[
              ...(view.period ? [{ k: L.period, v: view.period }] : []),
              ...(view.avg_open_rate === null ? [] : [{ k: L.avg, v: rate(Math.round(view.avg_open_rate)) }]),
              ...(view.existing ? [{ k: L.existing, v: n(L.existingValue, view.existing) }] : []),
            ]}>
              {view.skipped > 0 && (
                <ImportSkipped label={L.skipped} count={n(L.lines, view.skipped)} openText={L.open} closeText={L.closeSkips}
                  lines={view.skips.slice(0, SHOWN).map((s) => n(L.line, s.row).replace("{reason}", () => s.reason))}
                  more={view.skipped > SHOWN ? n(L.more, view.skipped - SHOWN) : undefined}
                  download={{ href: `${base}?skips=${view.token}`, label: L.download }} />
              )}
            </ImportNumbers>
          }
          foot={
            <ImportFoot
              note={<>{error && <span className="ig-note ig-qerr" role="alert">{error.text}</span>}{view.count ? L.quiet : L.nothing}</>}
              button={error?.gone ? { label: L.otherFile, onClick: otherFile }
                : { label: busy ? L.going : error ? L.retry : n(L.go, view.count), disabled: busy || !view.count, onClick: () => void run() }}
            />
          }
        >
          {view.preview.length > 0 && (
            <>
              <h3 ref={look} tabIndex={-1} className="ig-lt">{L.look}</h3>
              <table className="ig-tb ig-send">
                <thead><tr>{[L.subject, L.date, L.recipients, L.openRate, L.clickRate].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
                <tbody>
                  {view.preview.map((r) => (
                    <tr key={r.row}><td>{r.subject}</td><td>{date(r.date)}</td><td>{r.recipients === null ? "-" : n(L.people, r.recipients)}</td><td>{rate(r.open_rate)}</td><td>{rate(r.click_rate)}</td></tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </ImportColumns>
      )}
    </ImportWindow>
  );
}
