"use client";
// 설문 응답 가져오기 창(시안 ImportPlace res/file, res/look). 파일 -> 첫 응답 미리 보기와 숫자 -> 진행.
// 무엇이 몇 개인지는 서버의 preview 가 정한다(docs/import.md)
import { useEffect, useRef, useState, type RefObject } from "react";
import { ImportColumns, ImportFileStep, ImportFoot, ImportNumbers, ImportSkipped, ImportStop, ImportWindow, type FileStepLabels } from "./ImportWindow";
import type { NumbersLabels } from "./ImportPlanPane";
import { gzip } from "./file";
import type { Summary } from "@/lib/import";

export type ResponsesLabels = {
  win: { title: string; close: string; file: FileStepLabels }; num: NumbersLabels; other: string; planGone: string;
  resp: Record<"first" | "colFile" | "colValue" | "colTo" | "cap" | "count" | "existing" | "quiet" | "allExisting" | "nothing" | "go" | "progress" | "stopped", string>;
  run: Record<"after" | "bar" | "resume" | "stopAsk" | "stop" | "go" | "stopping" | "failed" | "forbidden", string>;
};
type Preview = { token: string; summary: Summary; chunks: number; skips: { row: number; reason: string }[] };
type Step = { import_id?: string; done?: boolean; counts?: Record<string, number>; error?: string; message?: string };
// stopped 의 gone 은 더 이어서 할 수 없는 것(파일을 다시 올려야 한다)
type Run = { state: "running" | "stopping" | "stopped"; saved: number; why?: string; gone?: boolean };

const SHOWN = 5;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// onClose: 창을 내린다. saved 는 조각을 하나라도 저장했는지다(저장했으면 목록을 새로 읽어야 한다). done 은 끝까지 가져온 것
export function ImportResponses({ ws, formId, planHref, labels: L, returnFocus, onClose }: {
  ws: string; formId: string; planHref: string; labels: ResponsesLabels; returnFocus?: RefObject<HTMLElement | null>; onClose: (saved: boolean, done?: { id: string; n: number }) => void;
}) {
  const base = `/api/console/${ws}/import`;
  const [pv, setPv] = useState<Preview | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState<string | null>(null); // 시작하지 못한 이유
  const [confirm, setConfirm] = useState(false);
  const live = useRef(false), stop = useRef(false), shown = useRef(true);
  // 다음에 보낼 조각. 멈춘 것은 [이어서 가져오기]로 그 조각부터 다시 보낸다
  const pos = useRef<{ next: number; import_id: string | null }>({ next: 0, import_id: null });
  const file = useRef<File | null>(null);
  const foot = useRef<HTMLDivElement>(null);
  useEffect(() => { shown.current = true; return () => { shown.current = false; stop.current = true; }; }, []);

  const post = async (action: string, data: unknown): Promise<{ ok: boolean; j: Step }> => {
    const r = await fetch(`${base}?action=${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) }).catch(() => null);
    return { ok: !!r?.ok, j: ((await r?.json().catch(() => null)) ?? {}) as Step };
  };

  async function upload(f: File) {
    const { body, gz } = await gzip(await f.arrayBuffer());
    const q = new URLSearchParams({ action: "preview", kind: "form_responses", form_id: formId, name: f.name });
    const r = await fetch(`${base}?${q}`, { method: "POST", body, headers: gz ? { "x-gzip": "1" } : {} });
    const j = await r.json();
    if (!r.ok) return j.message ? { message: j.message as string } : ((j.error as string) ?? "failed");
    if (!(j as Preview).summary.rows) { void post("cancel", { token: j.token }); return "empty"; }
    file.current = f;
    pos.current = { next: 0, import_id: null };
    setError(null); setRun(null); setPv(j as Preview);
  }
  // 고른 파일을 버린다. 저장을 시작한 것은 그대로 둔다
  const drop = () => { if (pv && !pos.current.import_id) void post("cancel", { token: pv.token }); };
  const otherFile = () => { drop(); setPv(null); setRun(null); setError(null); pos.current = { next: 0, import_id: null }; };

  // 요금제를 바꾸고 이 탭으로 돌아오면 같은 파일로 다시 계산한다
  const over = !!pv?.summary.limit?.over;
  const again = useRef(() => {});
  again.current = () => { const f = file.current; if (f && !run) { drop(); void upload(f).catch(() => setError(L.run.failed)); } };
  useEffect(() => {
    if (!over) return;
    const back = () => { if (document.visibilityState === "visible") again.current(); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [over]);

  // 조각을 차례로 보낸다. 응답이 없으면 같은 조각을 몇 번 다시 보낸다(서버는 같은 조각을 한 번만 반영한다)
  async function go(saved: number) {
    if (!pv || live.current) return;
    live.current = true; stop.current = false;
    setError(null); setConfirm(false); setRun({ state: "running", saved });
    for (;;) {
      const send = () => post("apply", { token: pv.token, n: pos.current.next, import_id: pos.current.import_id });
      let res = await send();
      for (let i = 1; i < 4 && !res.ok && !stop.current && (!res.j.error || res.j.error === "server_error"); i++) { await wait(i * 1000); res = await send(); }
      const { ok, j } = res;
      if (ok && j.import_id) {
        saved = j.counts?.responses ?? saved;
        pos.current = { next: pos.current.next + 1, import_id: j.import_id };
        if (j.done) { live.current = false; return onClose(true, { id: j.import_id, n: saved }); }
        if (!stop.current) { setRun({ state: "running", saved }); continue; }
      }
      live.current = false; setConfirm(false);
      if (!shown.current) return;
      if (stop.current) return onClose(!!pos.current.import_id);
      // 그 사이에 같은 파일이 가져와졌으면 계획을 버리고 파일 단계에서 알린다
      if (!pos.current.import_id && j.error === "same_file") { otherFile(); return setError(j.message ?? L.run.failed); }
      // 시작하지 않았으면 확인 단계에 이유를 적고 남는다
      if (!pos.current.import_id && j.error === "over_limit") { setRun(null); return setError(j.message ?? L.run.failed); }
      const gone = j.error === "plan_gone" || j.error === "not_found";
      return setRun({ state: "stopped", saved, gone, why: gone ? L.planGone : j.error === "forbidden" ? L.run.forbidden : L.run.failed });
    }
  }

  const running = run?.state === "running" || run?.state === "stopping";
  useEffect(() => {
    if (!running) return;
    const hold = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", hold);
    return () => window.removeEventListener("beforeunload", hold);
  }, [running]);
  // 누른 버튼이 사라지면 초점이 창 밖으로 빠진다. 바뀐 자리로 옮긴다
  useEffect(() => { if (run) (foot.current?.querySelector<HTMLElement>("[data-first]") ?? foot.current)?.focus(); }, [run?.state, confirm]); // eslint-disable-line react-hooks/exhaustive-deps

  function requestClose() {
    if (run?.state === "running") return setConfirm(true);
    if (run?.state === "stopping") return;
    drop();
    onClose(!!pos.current.import_id);
  }

  const s = pv?.summary, N = L.num;
  const fill = (text: string, v: number) => text.replace("{n}", v.toLocaleString(N.locale));
  const n = s?.responses ?? 0, skipped = s?.skipped ?? 0, limit = s?.limit;
  const rows = !s ? [] : ([
    [N.new, s.contacts_created, N.people], [N.existing, s.contacts_existing, N.people], [L.resp.existing, s.existing_responses, L.resp.count],
    [N.total, limit?.over ? limit.after : 0, N.people],
  ] as const).flatMap(([k, v, unit]) => (v ? [{ k, v: fill(unit, v) }] : []));

  return (
    <ImportWindow app="form" title={L.win.title} closeLabel={L.win.close} onClose={requestClose} returnFocus={returnFocus}>
      {!pv || !s ? (
        <ImportFileStep labels={L.win.file} templateHref={`${base}?template=form_responses&form_id=${formId}`} notice={error} onFile={upload} />
      ) : (
        <ImportColumns
          rightLabel={L.run.after}
          right={
            <>
              <ImportNumbers caption={L.resp.cap} value={fill(L.resp.count, n)} rows={rows}>
                {skipped > 0 && (
                  <ImportSkipped key={pv.token} label={N.skipped} count={fill(N.lines, skipped)} openText={N.open} closeText={N.close}
                    lines={pv.skips.slice(0, SHOWN).map((k) => fill(N.line, k.row).replace("{reason}", () => k.reason))}
                    more={skipped > SHOWN ? fill(N.more, skipped - SHOWN) : undefined}
                    download={{ href: `${base}?skips=${pv.token}`, label: N.download }} />
                )}
              </ImportNumbers>
              {limit?.over && limit.max !== null && <p className="ig-limit">{fill(N.limit, limit.max)} <a className="ig-lk" href={planHref} target="_blank" rel="noopener">{N.plan}</a></p>}
            </>
          }
          foot={
            <div ref={foot} tabIndex={-1} className="ig-run">
              {!run ? (
                <ImportFoot
                  note={n ? L.resp.quiet : s.existing_responses ? L.resp.allExisting : L.resp.nothing}
                  button={{ label: fill(L.resp.go, n), disabled: !n || !!limit?.over, onClick: () => void go(0) }}
                >
                  {error && <p className="ig-qerr" role="alert">{error}</p>}
                </ImportFoot>
              ) : run.state === "stopped" ? (
                <ImportFoot
                  note={<span role="alert">{fill(L.resp.stopped, run.saved)}{run.why && <span className="ig-why">{run.why}</span>}</span>}
                  button={run.gone ? { label: L.other, onClick: otherFile } : { label: L.run.resume, onClick: () => void go(run.saved) }}
                />
              ) : (
                <ImportFoot progress={{ text: fill(L.resp.progress, run.saved), label: L.run.bar, done: run.saved, total: n }}>
                  {run.state === "stopping" ? <p role="status">{L.run.stopping}</p> : confirm && (
                    <ImportStop ask={L.run.stopAsk} stop={L.run.stop} go={L.run.go} onGo={() => setConfirm(false)}
                      onStop={() => { stop.current = true; setConfirm(false); setRun({ state: "stopping", saved: run.saved }); }} />
                  )}
                </ImportFoot>
              )}
            </div>
          }
        >
          <h3 className="ig-h">{L.resp.first}</h3>
          <table className="ig-tb">
            <thead><tr><th>{L.resp.colFile}</th><th>{L.resp.colValue}</th><th>{L.resp.colTo}</th></tr></thead>
            <tbody>{(s.first_row ?? []).map((c, i) => <tr key={i}><td>{c.header}</td><td>{c.value || "-"}</td><td>{c.to_label}</td></tr>)}</tbody>
          </table>
        </ImportColumns>
      )}
    </ImportWindow>
  );
}
