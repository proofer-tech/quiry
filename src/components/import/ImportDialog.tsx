"use client";
// 고객과 받아 둔 동의를 가져오는 창 하나(시안 ImportGuide). 고객 목록, 약관과 동의 목록, 고객 설정이 연다.
// 파일 -> 질문과 숫자 -> 진행 -> 끝을 차례로 보인다. 무엇을 묻고 몇 명인지는 서버가 정한다(docs/import.md)
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { ImportAsk, useImportAsk, type AskLabels, type AskView } from "./ImportAsk";
import { ImportColumns, ImportFileStep, ImportFoot, ImportWindow, type FileStepLabels } from "./ImportWindow";
import { ImportPlanFoot, ImportPlanNumbers, numberRows, type NumbersLabels } from "./ImportPlanPane";
import { ImportUndo, type UndoLabels } from "./ImportUndo";
import { gzip } from "./file";
import type { Answers } from "@/lib/import-consent";
import type { OpenImport } from "@/lib/import-store";

export type DialogLabels = {
  win: { title: string; close: string; file: FileStepLabels }; ask: AskLabels; num: NumbersLabels; undo: UndoLabels;
  run: Record<"opening" | "after" | "progress" | "bar" | "stopped" | "resume" | "stopAsk" | "stop" | "go" | "stopping" | "done" | "keepSource" | "undo" | "result" | "view" | "close" | "until" | "failed" | "forbidden" | "planGone", string>;
};
// 끝난 가져오기: 저장한 고객 수와 동의 건수
export type ImportDone = { import_id: string; contacts: number; consents: number };

type Step = { import_id?: string; done?: boolean; saved?: number; counts?: Record<string, number>; error?: string; message?: string };
type Pos = { token: string; next: number; import_id: string | null };
// stopped 의 gone 은 더 이어서 할 수 없는 것(파일을 다시 올려야 한다)
type Run = { state: "running" | "stopping"; saved: number } | { state: "stopped"; saved: number; why?: string; gone?: boolean };

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// from: 여는 자리(lead 고객 목록, term 약관과 동의 목록, set 고객 설정). site: from=term 일 때 고른 사이트 id(필수).
// resume: 멈춘 가져오기의 token. 주면 열자마자 이어서 가져온다.
// onClose: 창을 내린다. 끝난 뒤 닫으면 결과를 준다. 하다가 멈춘 것도 저장한 고객은 남으므로 닫힐 때마다 목록을 새로 읽는다.
// onUndone: 끝 화면에서 되돌렸다. 창을 내리고 labels.undo.undone 토스트를 띄운다
export function ImportDialog({ ws, from, site, labels: L, resume, returnFocus, onClose, onUndone }: {
  ws: string; from: "lead" | "term" | "set"; site?: string; labels: DialogLabels; resume?: string; returnFocus?: RefObject<HTMLElement | null>;
  onClose: (done?: ImportDone) => void; onUndone: () => void;
}) {
  const base = `/api/console/${ws}/import`;
  const ask = useImportAsk(ws);
  const { view, load, send } = ask;
  const [step, setStep] = useState<"opening" | "file" | "ask">("opening");
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState<string | null>(null); // 시작하지 못한 이유
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState<ImportDone | null>(null);
  const [undoing, setUndoing] = useState(false);
  const live = useRef(false), shown = useRef(true), stop = useRef(false), pos = useRef<Pos | null>(null);
  const foot = useRef<HTMLDivElement>(null), title = useRef<HTMLHeadingElement>(null), undoBtn = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  const post = useCallback(async (action: string, data: unknown): Promise<{ ok: boolean; j: Step }> => {
    const r = await fetch(`${base}?action=${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) }).catch(() => null);
    return { ok: !!r?.ok, j: ((await r?.json().catch(() => null)) ?? {}) as Step };
  }, [base]);
  const listOpen = useCallback(async () => {
    const r = await fetch(`${base}?open=1&kind=contacts`).catch(() => null);
    return ((await r?.json().catch(() => null)) as { open?: OpenImport[] } | null)?.open ?? null;
  }, [base]);

  // 조각을 차례로 보낸다. 응답이 없으면 같은 조각을 몇 번 다시 보낸다(서버는 같은 조각을 한 번만 반영한다)
  const go = useCallback(async (start: Pos, saved: number) => {
    if (live.current) return;
    live.current = true; stop.current = false; pos.current = start;
    setError(null); setConfirm(false); setRun({ state: "running", saved });
    for (;;) {
      const p: Pos = pos.current!;
      let res = await post("apply", { token: p.token, n: p.next, import_id: p.import_id });
      for (let i = 1; i < 4 && !res.ok && !stop.current && (!res.j.error || res.j.error === "server_error"); i++) {
        await wait(i * 1000);
        res = await post("apply", { token: p.token, n: p.next, import_id: p.import_id });
      }
      const { ok, j } = res;
      if (ok && j.import_id) {
        saved = j.saved ?? saved;
        pos.current = { ...p, next: p.next + 1, import_id: j.import_id };
        if (j.done) {
          live.current = false; setRun(null); setConfirm(false);
          return setDone({ import_id: j.import_id, contacts: saved, consents: j.counts?.consents_saved ?? 0 });
        }
        if (!stop.current) { setRun({ state: "running", saved }); continue; }
      }
      live.current = false; setConfirm(false);
      if (!shown.current) return;
      if (stop.current) return close.current();
      if (!p.import_id && (j.error === "over_limit" || j.error === "not_ready")) { // 시작하지 않았다. 숫자를 다시 받아 답을 고치게 한다
        setRun(null); setError(j.message ?? null);
        return void send((a) => a);
      }
      const gone = j.error === "plan_gone" || j.error === "not_found";
      return setRun({ state: "stopped", saved, gone, why: gone ? L.run.planGone : j.error === "forbidden" ? L.run.forbidden : L.run.failed });
    }
  }, [post, send, L]);

  // 열 때: 24시간 안에 같은 화면에서 올린 것이 있으면 이어서 보인다
  useEffect(() => {
    let on = true;
    shown.current = true; stop.current = false;
    (async () => {
      const mine = ((await listOpen()) ?? []).filter((o) => (resume ? o.token === resume : o.mine && o.from === from && (from !== "term" || o.site === site)))
        .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
      const { ok, j } = mine && on ? await post("answer", { token: mine.token }) : { ok: false, j: {} };
      if (!on) return;
      if (!mine || !ok) return setStep("file");
      const v = j as unknown as AskView & { answers: Answers };
      load(v, v.answers); setStep("ask");
      if (!mine.import_id) return;
      const at = { token: mine.token, next: mine.next, import_id: mine.import_id };
      if (resume) return void go(at, mine.contacts);
      pos.current = at;
      setRun({ state: "stopped", saved: mine.contacts });
    })();
    return () => { on = false; shown.current = false; stop.current = true; };
    // 여는 자리는 열려 있는 동안 바뀌지 않는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const running = run?.state === "running" || run?.state === "stopping";
  useEffect(() => {
    if (!running) return;
    const hold = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", hold);
    return () => window.removeEventListener("beforeunload", hold);
  }, [running]);
  // 누른 버튼이 사라지면 초점이 창 밖으로 빠진다. 바뀐 자리로 옮긴다
  useEffect(() => { if (run) (foot.current?.querySelector<HTMLElement>("[data-first]") ?? foot.current)?.focus(); }, [run?.state, confirm]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (done) title.current?.focus(); }, [done]);

  async function upload(file: File) {
    const { body, gz } = await gzip(await file.arrayBuffer());
    const q = new URLSearchParams({ action: "plan", kind: "contacts", from, name: file.name, ...(site ? { site } : {}) });
    const r = await fetch(`${base}?${q}`, { method: "POST", body, headers: gz ? { "x-gzip": "1" } : {} });
    const j = await r.json();
    if (!r.ok) return (j.error as string) ?? "failed";
    pos.current = null; setError(null); setRun(null);
    load(j as AskView); setStep("ask");
  }
  // 고른 파일과 답을 버린다. 하다가 멈춘 것은 설정의 최근 가져오기에서 이어서 할 수 있게 둔다
  const otherFile = (token?: string) => {
    if (token && !pos.current) void post("cancel", { token });
    load(null); setRun(null); setError(null); pos.current = null; setStep("file");
  };
  async function proceed() {
    const p = pos.current;
    if (!p || run?.state !== "stopped") return;
    // 응답을 못 받은 조각이나 다른 멤버가 이어서 한 것이 있을 수 있어 다음 조각을 다시 묻는다
    const o = (await listOpen())?.find((x) => x.token === p.token);
    await go(o ? { token: p.token, next: o.next, import_id: o.import_id } : p, o?.contacts ?? run.saved);
  }
  function requestClose() {
    if (done) return onClose(done);
    if (run?.state === "running") return setConfirm(true);
    onClose();
  }

  const n = (s: string, v: number) => s.replace("{n}", v.toLocaleString(L.num.locale));
  const template = `${base}?template=contacts${from === "term" && site ? `&from=term&site=${site}` : ""}`;

  return (
    <ImportWindow app={from === "term" ? "term" : "lead"} title={L.win.title} closeLabel={L.win.close} onClose={requestClose} returnFocus={returnFocus}>
      {done ? (
        <div className="ig-done">
          <span className="ig-ck"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg></span>
          <h3 ref={title} tabIndex={-1} className="ig-big">{n(L.run.done, done.contacts)}</h3>
          {view && <dl className="ig-dl">{numberRows(view, from, L.num, true).map((r) => <div key={r.k}><dt>{r.k}</dt><dd>{r.v}</dd></div>)}</dl>}
          <p className="ig-src">{L.run.keepSource}</p>
          {undoing ? (
            <ImportUndo ws={ws} importId={done.import_id} contacts={done.contacts} labels={L.undo} layout="done" onUndone={onUndone}
              onCancel={() => { setUndoing(false); requestAnimationFrame(() => undoBtn.current?.focus()); }} />
          ) : (
            <>
              <div className="ig-acts">
                <button ref={undoBtn} type="button" className="ig-btn line" onClick={() => setUndoing(true)}>{L.run.undo}</button>
                <a className="ig-btn line" href={`${base}?result=${done.import_id}`} download>{L.run.result}</a>
                <button type="button" className="ig-btn" onClick={() => onClose(done)}>{from === "lead" ? L.run.view : L.run.close}</button>
              </div>
              <p className="ig-cap ig-until">{L.run.until}</p>
            </>
          )}
        </div>
      ) : step === "file" ? (
        <ImportFileStep labels={L.win.file} templateHref={template} onFile={upload} />
      ) : step === "opening" || !view ? (
        <div className="ig-wait" role="status">{L.run.opening}</div>
      ) : (
        <ImportColumns
          rightLabel={L.run.after}
          right={<ImportPlanNumbers view={view} from={from} labels={L.num} base={base} planHref={`/console/${ws}/settings/plan`} busy={!!run}
            consentedOnly={!!ask.answers.current.consented_only} onConsentedOnly={(on) => void send((a) => ({ ...a, consented_only: on }))} onRefresh={() => { if (!run) void send((a) => a); }} />}
          foot={
            <div ref={foot} tabIndex={-1} className="ig-run">
              {!run ? (
                <ImportPlanFoot view={view} labels={L.num} reopened={ask.editing || ask.pending} onImport={() => void go({ token: view.token, next: 0, import_id: null }, 0)}>
                  {error && <p className="ig-qerr" role="alert">{error}</p>}
                </ImportPlanFoot>
              ) : run.state === "stopped" ? (
                <ImportFoot
                  note={<span role="alert">{n(L.run.stopped, run.saved)}{run.why && <span className="ig-why">{run.why}</span>}</span>}
                  button={run.gone ? { label: L.ask.otherAria, onClick: () => otherFile() } : { label: L.run.resume, onClick: () => void proceed() }}
                >
                  {!run.gone && <button type="button" className="ig-lk" onClick={() => otherFile()}>{L.ask.otherAria}</button>}
                </ImportFoot>
              ) : (
                <ImportFoot progress={{ text: n(L.run.progress, run.saved), label: L.run.bar, done: run.saved, total: view.numbers.contacts }}>
                  {run.state === "stopping" ? <p role="status">{L.run.stopping}</p> : confirm && (
                    <div className="ig-stop" role="group" aria-label={L.run.stopAsk}>
                      <p role="alert">{L.run.stopAsk}</p>
                      <div className="ig-row">
                        <button type="button" className="ig-btn line" onClick={() => { stop.current = true; setConfirm(false); setRun({ state: "stopping", saved: run.saved }); }}>{L.run.stop}</button>
                        <button type="button" className="ig-btn" data-first onClick={() => setConfirm(false)}>{L.run.go}</button>
                      </div>
                    </div>
                  )}
                </ImportFoot>
              )}
            </div>
          }
        >
          <ImportAsk ask={ask} labels={L.ask} busy={!!run} onOtherFile={() => otherFile(view.token)} />
        </ImportColumns>
      )}
    </ImportWindow>
  );
}
