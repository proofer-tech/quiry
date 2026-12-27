"use client";
// 가져오기 공용 창의 질문 칸(시안 ImportGuide, 원문 13-16). ImportColumns 의 왼쪽(children)에 넣는다.
// 파일 줄, "파일에서 찾은 정보" 줄과 열 표, 질문을 그리고 답 전체를 ?action=answer 로 보낸다. 무엇을 묻는지와 숫자는 서버가 정한다
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Answers } from "@/lib/import-consent";
import type { PlanView } from "@/lib/import-ask";

export type AskView = PlanView & { token: string; expires_at: string };
export type AskLabels = Record<"file" | "fileRows" | "other" | "otherAria" | "found" | "foundStibee" | "change" | "changeAria" | "keep" | "colAria"
  | "paste" | "textAria" | "since" | "use" | "add" | "needBody" | "needDate" | "saved" | "savedOne" | "noText" | "termsTitle" | "failed", string>;

// 창의 답 상태. 숫자 칸과 버튼도 같은 값을 쓴다.
// editing: [바꾸기]로 다시 펼쳐 둔 동안(버튼을 끈다). pending: 답을 보내고 아직 못 받은 동안.
// load(view): 파일을 읽은 뒤. 답을 비운다(이어서 할 때는 답을 함께 준다). load(null): 모두 지운다
export function useImportAsk(ws: string) {
  const [view, setView] = useState<AskView | null>(null);
  const [edit, setEdit] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const answers = useRef<Answers>({}), seq = useRef(0), token = useRef("");
  const load = useCallback((v: AskView | null, a: Answers = {}) => {
    seq.current++; answers.current = a; token.current = v?.token ?? "";
    setView(v); setEdit(null); setPending(false);
  }, []);
  // 마지막에 보낸 답의 응답만 화면에 둔다. 실패하면 답을 되돌리고 보일 문장("" 는 화면의 기본 문장)을 준다
  const send = useCallback(async (change: (a: Answers) => Answers): Promise<{ view: AskView } | { error: string } | null> => {
    const before = answers.current, next = change(before), my = ++seq.current;
    answers.current = next; setPending(true);
    const res = await fetch(`/api/console/${ws}/import?action=answer`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: token.current, answers: next }) }).catch(() => null);
    const body = await res?.json().catch(() => null);
    if (my !== seq.current) return null;
    setPending(false);
    if (!res?.ok || !body?.questions) { answers.current = before; return { error: typeof body?.message === "string" ? body.message : "" }; }
    setView(body as AskView);
    return { view: body as AskView };
  }, [ws]);
  return { view, answers, edit, setEdit, editing: edit !== null, pending, load, send };
}

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => String(v[k] ?? m));
const Tick = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>;

function Row({ id, state, mark, title, answer, edit, children }: {
  id: string; state: "open" | "done" | "wait"; mark: ReactNode; title: string; answer?: string;
  edit?: { text: string; label: string; onClick: () => void }; children?: ReactNode;
}) {
  return (
    <section className="ig-q" data-id={id} data-s={state}>
      <span className="ig-n">{mark}</span>
      <h3 className="ig-t" id={`ig-q-${id}`}>{title}</h3>
      {edit && <button type="button" className="ig-lk" aria-label={edit.label} onClick={edit.onClick}>{edit.text}</button>}
      {state === "done" && answer !== undefined && <p className="ig-a">{answer}</p>}
      {state === "open" && <div className="ig-b" role="group" aria-labelledby={`ig-q-${id}`}>{children}</div>}
    </section>
  );
}

type Column = PlanView["columns"][number];
// 열 표에서 고른 자리를 답으로 옮긴다. 알아본 자리를 고르면 바꾼 것을 지우고, 나머지는 그 열을 고객 열에서 빼고 처리를 적는다
export function moveColumn(a: Answers, c: Pick<Column, "i" | "header">, dest: string): Answers {
  const columns = { ...a.columns }, extra = { ...a.extra };
  if (dest === "new" || dest === "memo" || dest === "skip" || dest.startsWith("field:")) {
    columns[c.i] = "extra";
    extra[c.header] = dest === "new" ? "field" : (dest as "memo");
  } else { delete columns[c.i]; delete extra[c.header]; }
  return { ...a, columns, extra };
}

type Text = { body: string; effective_on: string };

// 문구 붙여넣기. 모두 빈 칸은 버리고, 한쪽만 찬 칸이 있으면 그 칸에 초점을 옮기고 빠진 것을 알린다. errors 는 서버가 돌려준 날짜 오류
function Paste({ L, texts, setTexts, errors, busy, onUse }: { L: AskLabels; texts: Text[]; setTexts: (t: Text[]) => void; errors: PlanView["errors"]; busy: boolean; onUse: (t: Text[]) => void }) {
  const [miss, setMiss] = useState<{ i: number; key: "body" | "effective_on" } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const patch = (i: number, p: Partial<Text>) => { setMiss(null); setTexts(texts.map((x, j) => (j === i ? { ...x, ...p } : x))); };
  const full = (x: Text) => !!x.body.trim() && !!x.effective_on;
  function use() {
    const kept = texts.filter((x) => x.body.trim() || x.effective_on);
    const i = kept.findIndex((x) => !full(x));
    setTexts(kept);
    if (i < 0) return onUse(kept);
    const key = kept[i].body.trim() ? "effective_on" : "body";
    setMiss({ i, key });
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-f="terms_texts.${i}.${key}"]`)?.focus());
  }
  return (
    <div ref={root} className="ig-paste">
      {texts.map((x, i) => {
        const why = [...(miss?.i === i ? [miss.key === "body" ? L.needBody : L.needDate] : []), ...errors.filter((e) => e.field.startsWith(`terms_texts.${i}.`)).map((e) => e.text)];
        const bad = (key: string) => ((miss?.i === i && miss.key === key) || errors.some((e) => e.field === `terms_texts.${i}.${key}`) ? { "aria-invalid": true, "aria-describedby": `ig-terr-${i}` } : {});
        return (
          <div key={i} className="ig-text">
            <textarea className="ig-ta" data-f={`terms_texts.${i}.body`} aria-label={L.textAria} placeholder={L.paste} value={x.body} onChange={(e) => patch(i, { body: e.target.value })} {...bad("body")} />
            <label className="ig-since"><span>{L.since}</span><input className="ig-in" type="date" data-f={`terms_texts.${i}.effective_on`} value={x.effective_on} onChange={(e) => patch(i, { effective_on: e.target.value })} {...bad("effective_on")} /></label>
            {why.length > 0 && <p className="ig-qerr" id={`ig-terr-${i}`} role="alert">{why.join(" ")}</p>}
          </div>
        );
      })}
      <div className="ig-acts">
        <button type="button" className="ig-btn" disabled={busy || !texts.some(full)} onClick={use}>{L.use}</button>
        <button type="button" className="ig-btn line" onClick={() => setTexts([...texts, { body: "", effective_on: "" }])}>{L.add}</button>
      </div>
    </div>
  );
}

// busy: 가져오는 중(답을 바꿀 수 없다). onOtherFile: 답을 모두 지운 뒤 파일 단계로 돌아간다
export function ImportAsk({ ask, labels: L, busy, onOtherFile }: { ask: ReturnType<typeof useImportAsk>; labels: AskLabels; busy?: boolean; onOtherFile: () => void }) {
  const { view, answers, edit, setEdit, pending, load, send } = ask;
  const root = useRef<HTMLDivElement>(null);
  const focus = useRef<string | null>(""); // 답하거나 펼친 뒤 초점을 옮길 줄. "" 는 처음 펼친 질문
  const [error, setError] = useState<string | null>(null);
  const [pasting, setPasting] = useState(false);
  const [texts, setTexts] = useState<Text[]>(() => answers.current.terms_texts ?? [{ body: "", effective_on: "" }]);

  const current = !view || busy ? null : edit ?? (view.errors.length ? "terms" : view.questions.find((q) => q.required && q.answer === null)?.id ?? null);
  // 펼친 것이 사라지면 초점이 창 밖으로 빠진다. 다음에 펼친 질문의 첫 조작 자리로, 없으면 방금 답한 줄의 [바꾸기]로 옮긴다
  useEffect(() => {
    if (focus.current === null) return;
    const q = (id: string) => root.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
    const target = current ? q(current)?.querySelector<HTMLElement>(".ig-b :is(button,select,textarea)") : q(focus.current)?.querySelector<HTMLElement>(".ig-lk");
    focus.current = null;
    target?.focus();
  }, [current, view]);
  if (!view) return null;

  const open = (id: string | null, from = id) => { setError(null); setPasting(false); focus.current = from; setEdit(id); };
  async function put(id: string, change: (a: Answers) => Answers, keep = false) {
    if (busy) return;
    setError(null);
    const r = await send(change);
    if (!r) return;
    if ("error" in r) return setError(r.error || L.failed);
    if (keep || (id === "terms" && r.view.errors.length)) return;
    open(null, id);
  }
  const answer = (id: string, value: string) => put(id, (a) => (id.startsWith("extra:") ? { ...a, extra: { ...a.extra, [id.slice(6)]: value as "field" } } : { ...a, [id]: value }));
  const move = (c: Column, dest: string) => put("cols", (a) => moveColumn(a, c, dest), true);

  const change = (id: string, title: string) => (busy ? undefined : { text: L.change, label: fill(L.changeAria, { title }), onClick: () => open(id) });
  const found = view.file.stibee ? L.foundStibee : L.found;
  const asked = new Set(view.questions.map((q) => q.id));
  const saved = answers.current.terms_texts?.length ?? 0;
  let number = 0;

  return (
    <div ref={root} aria-busy={pending || undefined}>
      <Row id="file" state="done" mark={<Tick />} title={L.file} answer={fill(L.fileRows, { name: view.file.name, n: view.file.rows.toLocaleString() })}
        edit={busy ? undefined : { text: L.other, label: L.otherAria, onClick: () => { load(null); onOtherFile(); } }} />
      <Row id="cols" state={current === "cols" ? "open" : "done"} mark={<Tick />} title={found} answer={view.found.join(", ")} edit={current === "cols" ? undefined : change("cols", found)}>
        <div>
          {view.columns.filter((c) => !asked.has(`extra:${c.header}`)).map((c) => (
            <div key={c.i} className="ig-map">
              <span>{c.header}</span><span>{c.example}</span>
              <select className="ig-in" aria-label={fill(L.colAria, { name: c.header })} value={c.dest} onChange={(e) => move(c, e.target.value)}>
                {c.dests.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
              </select>
            </div>
          ))}
        </div>
        {error !== null && <p className="ig-qerr" role="alert">{error}</p>}
        <div className="ig-acts"><button type="button" className="ig-btn" disabled={pending} onClick={() => open(null, "cols")}>{L.keep}</button></div>
      </Row>
      {view.questions.map((q) => {
        const isOpen = current === q.id, done = !isOpen && (!q.required || q.answer !== null);
        if (q.required) number++;
        const title = q.id === "terms" && !q.required && !isOpen ? L.termsTitle : q.text;
        const chosen = q.id === "terms"
          ? (q.answer === "text" ? fill(saved === 1 ? L.savedOne : L.saved, { n: saved }) : L.noText)
          : q.options.find((o) => o.value === q.answer)?.label ?? "";
        const paste = q.id === "terms" && (pasting || answers.current.terms === "text");
        return (
          <Row key={q.id} id={q.id} state={isOpen ? "open" : done ? "done" : "wait"} mark={done || !q.required ? <Tick /> : number} title={title} answer={chosen}
            edit={done ? change(q.id, q.text) : undefined}>
            {q.options.map((o) => {
              const text = q.id === "terms" && o.value === "text";
              return (
                <button key={o.value} type="button" className="ig-o" aria-pressed={text ? paste : !paste && q.answer === o.value} aria-disabled={pending || undefined}
                  onClick={() => { if (pending) return; if (text) return setPasting(true); setPasting(false); answer(q.id, o.value); }}>
                  <span><b>{o.label}</b>{o.hint && <small>{o.hint}</small>}</span>
                </button>
              );
            })}
            {paste && <Paste L={L} texts={texts} setTexts={setTexts} errors={view.errors} busy={pending} onUse={(t) => put("terms", (a) => ({ ...a, terms: "text", terms_texts: t }))} />}
            {error !== null && <p className="ig-qerr" role="alert">{error}</p>}
          </Row>
        );
      })}
    </div>
  );
}
