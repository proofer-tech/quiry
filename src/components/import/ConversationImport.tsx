"use client";
// 지난 대화 가져오기 창 하나(시안 ImportPlace, ImportPlaceInboxLook). 문의 빈 화면과 문의 설정이 연다.
// 파일 -> 첫 대화 미리 보기와 숫자 -> 진행. 끝나면 창을 내리고 부르는 쪽이 목록과 토스트를 보인다
import { useEffect, useRef, useState, type RefObject } from "react";
import { ImportColumns, ImportFileStep, ImportFoot, ImportNumbers, ImportSkipped, ImportToast, ImportWindow, type FileStepLabels } from "./ImportWindow";
import { ImportUndo, type UndoLabels } from "./ImportUndo";
import { gzip } from "./file";

export type ConversationImportLabels = {
  undo: UndoLabels; // 되묻기와 되돌린 뒤. {n} 은 대화 수
  place: Record<"head" | "title" | "sub" | "done" | "doneOne", string>; // 여는 줄과 끝난 뒤 토스트
  win: { title: string; close: string; file: FileStepLabels };
  text: Record<"locale" | "opening" | "after" | "look" | "who" | "body" | "at" | "site" | "cap" | "count" | "messages" | "new" | "existing" | "people" | "total" | "skipped" | "line" | "lines" | "more" | "open" | "close" | "download" | "limit" | "plan" | "quiet" | "nothing" | "empty" | "go" | "goOne" | "progress" | "bar" | "stopped" | "resume" | "stopAsk" | "stop" | "continue" | "stopping" | "failed" | "forbidden" | "planGone", string>;
};

type Preview = {
  token: string; chunks: number; skips: { row: number; reason: string }[];
  sites: { id: string; name: string }[]; site: string | null;
  summary: {
    conversations: number; messages: number; conversations_existing: number; contacts_created: number; skipped: number;
    limit: { over: boolean; after: number; max: number | null };
    first?: { msgs: { who: string; body: string; at: string }[] };
  };
};
type Step = { import_id?: string; done?: boolean; counts?: Record<string, number>; error?: string; message?: string };
// next: 다음에 보낼 조각. stopped 의 gone 은 파일을 다시 올려야 하는 것
type Run = { state: "running" | "stopping" | "stopped"; next: number; importId: string | null; why?: string; gone?: boolean };

const SHOWN = 5;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// onClose: 창을 내린다. 다 가져왔으면 가져온 대화 수를 준다. 하다가 멈춘 대화도 남으므로 닫힐 때마다 목록을 새로 읽는다
// (같은 파일을 다시 올리면 이미 있는 대화는 빠지므로 멈춘 것은 따로 이어 받지 않는다)
export function ConversationImport({ ws, labels: L, returnFocus, onClose }: {
  ws: string; labels: ConversationImportLabels; returnFocus?: RefObject<HTMLElement | null>;
  onClose: (done?: ConversationDone) => void;
}) {
  const T = L.text;
  const base = `/api/console/${ws}/import`;
  const [pv, setPv] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false); // 사이트를 바꿔 다시 읽는 중
  const [run, setRun] = useState<Run | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<{ name: string; body: BodyInit; gz: boolean } | null>(null);
  const stop = useRef(false), shown = useRef(true);
  const foot = useRef<HTMLDivElement>(null);
  const n = (s: string, v: number) => s.replace("{n}", v.toLocaleString(T.locale));

  const post = async (action: string, data: unknown): Promise<{ ok: boolean; j: Step }> => {
    const r = await fetch(`${base}?action=${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) }).catch(() => null);
    return { ok: !!r?.ok, j: ((await r?.json().catch(() => null)) ?? {}) as Step };
  };
  const preview = async (site: string | null) => {
    const f = file.current!;
    const q = new URLSearchParams({ action: "preview", kind: "conversations", name: f.name, ...(site ? { site } : {}) });
    const r = await fetch(`${base}?${q}`, { method: "POST", body: f.body, headers: f.gz ? { "x-gzip": "1" } : {} });
    const j = await r.json();
    return r.ok ? { pv: j as Preview } : { code: (j.error as string) ?? "failed" };
  };

  useEffect(() => { shown.current = true; return () => { shown.current = false; stop.current = true; }; }, []);
  const running = run?.state === "running" || run?.state === "stopping";
  useEffect(() => {
    if (!running) return;
    const hold = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", hold);
    return () => window.removeEventListener("beforeunload", hold);
  }, [running]);
  // 누른 버튼이 사라지면 초점이 창 밖으로 빠진다. 바뀐 자리로 옮긴다
  useEffect(() => { if (run) (foot.current?.querySelector<HTMLElement>("[data-first]") ?? foot.current)?.focus(); }, [run?.state, confirm]); // eslint-disable-line react-hooks/exhaustive-deps

  async function upload(f: File) {
    const { body, gz } = await gzip(await f.arrayBuffer());
    file.current = { name: f.name, body, gz };
    const r = await preview(null);
    if (!r.pv) return r.code;
    setPv(r.pv); setRun(null); setError(null);
  }
  // 같은 파일을 다시 읽는다(사이트를 바꿈, 요금제를 바꾸고 돌아옴). 앞의 계획은 버린다
  async function reread(site: string | null) {
    if (!pv || busy || run) return;
    setBusy(true); setError(null);
    const r = await preview(site).catch(() => null);
    if (!shown.current) return;
    setBusy(false);
    if (!r?.pv) return setError(T.failed);
    void post("cancel", { token: pv.token });
    setPv(r.pv);
  }
  const over = !!pv?.summary.limit.over;
  const again = useRef(() => {});
  again.current = () => void reread(pv?.site ?? null);
  useEffect(() => {
    if (!over) return;
    const back = () => { if (document.visibilityState === "visible") again.current(); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [over]);

  // 조각을 차례로 보낸다. 응답이 없으면 같은 조각을 몇 번 다시 보낸다(서버는 같은 조각을 한 번만 반영한다)
  async function go(next: number, importId: string | null) {
    stop.current = false;
    setError(null); setConfirm(false);
    for (;;) {
      setRun({ state: "running", next, importId });
      let res = await post("apply", { token: pv!.token, n: next, import_id: importId });
      for (let i = 1; i < 4 && !res.ok && !stop.current && (!res.j.error || res.j.error === "server_error"); i++) {
        await wait(i * 1000);
        res = await post("apply", { token: pv!.token, n: next, import_id: importId });
      }
      const { ok, j } = res;
      if (ok && j.import_id) {
        importId = j.import_id; next += 1;
        if (j.done) return onClose({ import_id: j.import_id, conversations: j.counts?.conversations ?? pv!.summary.conversations });
        if (!stop.current) continue;
      }
      if (!shown.current) return;
      setConfirm(false);
      if (stop.current) return onClose();
      if (!importId && j.error === "same_file") { // 시작하지 않았다. 계획을 버리고 파일 단계에서 알린다
        void post("cancel", { token: pv!.token });
        setRun(null); setPv(null); setError(j.message ?? T.failed);
        return;
      }
      if (!importId && j.error === "over_limit") { // 시작하지 않았다. 숫자를 다시 받는다
        setRun(null); setError(j.message ?? null);
        const r = await preview(pv!.site).catch(() => null);
        if (r?.pv) setPv(r.pv);
        return;
      }
      const gone = j.error === "plan_gone" || j.error === "not_found";
      return setRun({ state: "stopped", next, importId, gone, why: gone ? T.planGone : j.error === "forbidden" ? T.forbidden : T.failed });
    }
  }
  function requestClose() {
    if (run?.state === "running") return setConfirm(true);
    if (run?.state === "stopping") return;
    if (pv && !run) void post("cancel", { token: pv.token });
    onClose();
  }

  const s = pv?.summary;
  const rows = s ? ([
    [T.messages, s.messages, T.count], [T.new, s.contacts_created, T.people], [T.existing, s.conversations_existing, T.count],
    [T.total, s.limit.over ? s.limit.after : 0, T.people],
  ] as const).filter(([, v]) => v > 0).map(([k, v, unit]) => ({ k, v: n(unit, v) })) : [];
  const count = s?.conversations ?? 0;
  const note = count ? T.quiet : s?.conversations_existing ? T.nothing : T.empty;

  return (
    <ImportWindow app="inbox" title={L.win.title} closeLabel={L.win.close} onClose={requestClose} returnFocus={returnFocus}>
      {!pv || !s ? (
        <ImportFileStep labels={L.win.file} templateHref={`${base}?template=conversations`} notice={error} onFile={upload} />
      ) : (
        <ImportColumns
          rightLabel={T.after}
          right={
            <>
              <ImportNumbers caption={T.cap} value={n(T.count, count)} rows={rows}>
                {s.skipped > 0 && (
                  <ImportSkipped key={pv.token} label={T.skipped} count={n(T.lines, s.skipped)} lines={pv.skips.slice(0, SHOWN).map((k) => n(T.line, k.row).replace("{reason}", () => k.reason))}
                    more={s.skipped > SHOWN ? n(T.more, s.skipped - SHOWN) : undefined} openText={T.open} closeText={T.close} download={{ href: `${base}?skips=${pv.token}`, label: T.download }} />
                )}
              </ImportNumbers>
              {s.limit.over && s.limit.max !== null && (
                <p className="ig-limit">{n(T.limit, s.limit.max)} <a className="ig-lk" href={`/console/${ws}/settings/plan`} target="_blank" rel="noopener">{T.plan}</a></p>
              )}
            </>
          }
          foot={
            <div ref={foot} tabIndex={-1} className="ig-run">
              {!run ? (
                <ImportFoot note={busy ? T.opening : note} button={{ label: n(count === 1 ? T.goOne : T.go, count), disabled: busy || !count || s.limit.over, onClick: () => void go(0, null) }}>
                  {error && <p className="ig-qerr" role="alert">{error}</p>}
                </ImportFoot>
              ) : run.state === "stopped" ? (
                <ImportFoot
                  note={<span role="alert">{T.stopped}<span className="ig-why">{run.why}</span></span>}
                  button={run.gone ? undefined : { label: T.resume, onClick: () => void go(run.next, run.importId) }}
                />
              ) : (
                <ImportFoot progress={{ text: T.progress, label: T.bar, done: run.next, total: Math.max(pv.chunks, 1) }}>
                  {run.state === "stopping" ? <p role="status">{T.stopping}</p> : confirm && (
                    <div className="ig-stop" role="group" aria-label={T.stopAsk}>
                      <p role="alert">{T.stopAsk}</p>
                      <div className="ig-row">
                        <button type="button" className="ig-btn line" onClick={() => { stop.current = true; setConfirm(false); setRun({ ...run, state: "stopping" }); }}>{T.stop}</button>
                        <button type="button" className="ig-btn" data-first onClick={() => setConfirm(false)}>{T.continue}</button>
                      </div>
                    </div>
                  )}
                </ImportFoot>
              )}
            </div>
          }
        >
          {pv.sites.length > 1 && (
            <label className="ig-fd ig-site">
              <span>{T.site}</span>
              <select className="ig-in" value={pv.site ?? ""} disabled={busy || !!run} onChange={(e) => void reread(e.target.value)}>
                {pv.sites.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
          )}
          <h3 className="ig-h">{T.look}</h3>
          <table className="ig-tb ig-conv">
            <thead><tr><th>{T.who}</th><th>{T.body}</th><th>{T.at}</th></tr></thead>
            <tbody>{(s.first?.msgs ?? []).map((m, i) => <tr key={i}><td>{m.who}</td><td>{m.body}</td><td>{m.at}</td></tr>)}</tbody>
          </table>
        </ImportColumns>
      )}
    </ImportWindow>
  );
}

export type ConversationDone = { import_id: string; conversations: number };

// 끝난 뒤의 토스트: [되돌리기] 는 같은 자리에서 한 번 되묻고, 되돌리면 "되돌렸어요"
export function ConversationImportToast({ ws, labels: L, done, onUndone, onClose }: {
  ws: string; labels: ConversationImportLabels; done: ConversationDone; onUndone: () => void; onClose: () => void;
}) {
  const [step, setStep] = useState<"done" | "ask" | "undone">("done");
  const n = done.conversations;
  const close = { label: L.win.close, onClick: onClose };
  if (step === "ask") return (
    <ImportUndo ws={ws} importId={done.import_id} contacts={n} labels={L.undo} layout="toast" app="inbox" kept="keep_conversations"
      onUndone={() => { setStep("undone"); onUndone(); }}
      onCancel={() => { setStep("done"); requestAnimationFrame(() => document.querySelector<HTMLElement>(".ig-toast button")?.focus()); }} />
  );
  if (step === "undone") return <ImportToast app="inbox" text={L.undo.undone} actions={[close]} />;
  return (
    <ImportToast app="inbox" text={(n === 1 ? L.place.doneOne : L.place.done).replace("{n}", n.toLocaleString(L.text.locale))}
      actions={[{ label: L.undo.undo, line: true, onClick: () => setStep("ask") }, close]} />
  );
}
