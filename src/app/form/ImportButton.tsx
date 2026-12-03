"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Icon from "@/components/console/Icon";

type Q = { note: string; key: string; kind: string; label: string; required: boolean; hidden: boolean; options: string[] };
type Preview = { lines: number; total: number; required: number; changed: number; questions: Q[]; warnings: { row: number; code: string; text: string }[] };
const KIND: Record<string, string> = { name: "이름", email: "이메일", phone: "휴대폰", short_text: "짧은 글", long_text: "긴 글", single_choice: "하나 고르기", multi_choice: "여러 개 고르기" };
const COLS: [string, string][] = [["질문", "질문 이름. 응답 표의 열 이름이 돼요"], ["유형", "이름, 이메일, 휴대폰, 짧은 글, 긴 글, 하나 고르기, 여러 개 고르기"], ["키", "영어 소문자와 _. 비우면 질문 이름으로 만들어요"], ["필수", "예 또는 비움"], ["선택지", "고르기 질문만. | 로 나눠요"], ["안내 문구", "질문 아래 작은 글"], ["숨김", "예 면 사이트가 채워 넘기는 숨긴 질문"]];
const ERR: Record<string, string> = { empty: "질문이 한 줄도 없어요", missingColumn: "질문, 유형 열이 필요해요", tooManyRows: "질문은 200개까지 올릴 수 있어요", too_large: "파일이 너무 커요", forbidden: "설문을 만들 권한이 없어요", form_limit: "Free는 설문 1개까지 만들 수 있어요" };

// 설문 목록의 가져오기(시안 FormListImport, FormListImportPreview). 올리기 -> 미리 보기(쓰지 않음) -> 만들기 -> 편집 화면
export default function ImportButton({ ws, siteId, sites, blocked, tip }: { ws: string; siteId: string; sites: { id: string; name: string; domain: string }[]; blocked: boolean; tip: string }) {
  const dlg = useRef<HTMLDialogElement>(null), file = useRef<HTMLInputElement>(null), router = useRouter();
  const [f, setF] = useState<File | null>(null), [pv, setPv] = useState<Preview | null>(null), [title, setTitle] = useState(""), [site, setSite] = useState(siteId);
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const api = (action: string, extra = "") => `/api/console/${ws}/form-import?action=${action}&site_id=${site}${extra}`;
  const reset = () => { setF(null); setPv(null); setErr(""); setBusy(false); if (file.current) file.current.value = ""; };
  const close = () => { dlg.current?.close(); reset(); };
  const fail = async (r: Response) => { const j = (await r.json().catch(() => ({}))) as { error?: string }; setErr(ERR[j.error ?? ""] ?? "처리하지 못했어요. 잠시 뒤 다시 해 주세요"); setBusy(false); };

  async function pick(file: File) {
    setBusy(true); setErr(""); setF(file);
    const r = await fetch(api("preview"), { method: "POST", body: file });
    if (!r.ok) { setPv(null); return fail(r); }
    setPv((await r.json()) as Preview); setTitle(file.name.replace(/\.[^.]+$/, "").slice(0, 60)); setBusy(false);
  }
  async function make() {
    if (!f || !title.trim()) return;
    setBusy(true); setErr("");
    const r = await fetch(api("create", `&title=${encodeURIComponent(title.trim())}`), { method: "POST", body: f });
    if (!r.ok) return fail(r);
    router.push(`/${ws}/f/${((await r.json()) as { form_id: string }).form_id}`);
  }

  return (
    <div className="qf-newwrap">
      {blocked && <span className="qf-tip" role="tooltip" id="qf-imp-tip">{tip}</span>}
      <button type="button" className="qf-btn outline" aria-disabled={blocked} aria-describedby={blocked ? "qf-imp-tip" : undefined} onClick={() => { if (!blocked) dlg.current?.showModal(); }}><Icon name="upload" />가져오기</button>
      <dialog ref={dlg} className="qf-dlg" onClose={reset} aria-labelledby="qf-imp-h">
        <header className="qf-dlg-head"><h2 id="qf-imp-h">설문 가져오기</h2><button type="button" className="qf-dlg-x" aria-label="닫기" onClick={close}><Icon name="x" /></button></header>
        {!pv ? (
          <div className="qf-dlg-body">
            <p>다른 설문 도구에서 쓰던 질문을 옮겨 새 설문을 만들어요. 질문 템플릿에 한 줄에 질문 하나씩 채워 올려 주세요.</p>
            <div className="qf-dlg-row"><strong>질문 템플릿</strong><a className="qf-btn outline xs" href={`/api/console/${ws}/form-import`} download><Icon name="download" />템플릿 받기</a></div>
            <table className="qf-dlg-cols"><thead><tr><th>열</th><th>넣는 값</th></tr></thead><tbody>{COLS.map(([c, d], i) => <tr key={c}><td>{c}{i < 2 && <span aria-label="필수"> *</span>}</td><td>{d}</td></tr>)}</tbody></table>
            <label className="qf-drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const d = e.dataTransfer.files[0]; if (d) pick(d); }}>
              <span>CSV 파일을 여기로 끌어 오거나 <u>골라 주세요</u></span>
              <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const d = e.target.files?.[0]; if (d) pick(d); }} />
            </label>
            <p className="qf-dlg-help">머리글은 한글, 영어 둘 다 돼요. 질문 200개까지</p>
            <p className="qf-dlg-help">모르는 유형은 짧은 글로 만들고 미리 보기에서 알려 드려요. 응답은 설문을 만든 뒤 응답 탭의 가져오기로 옮겨요.</p>
            {busy && <p role="status">읽는 중이에요</p>}
            {err && <div className="qf-note warn" role="alert"><Icon name="info" /><span>{err}</span></div>}
            <footer className="qf-dlg-foot"><button type="button" className="qf-btn outline" onClick={close}>닫기</button></footer>
          </div>
        ) : (
          <div className="qf-dlg-body">
            <div className="qf-dlg-row"><strong>{f?.name}</strong><span className="qf-dlg-lines">{pv.lines}줄</span><button type="button" className="qf-btn ghost xs qf-dlg-again" onClick={reset}>다른 파일 올리기</button></div>
            <label className="qf-dlg-field">설문 이름<input value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} /></label>
            <label className="qf-dlg-field">사이트<select value={site} onChange={(e) => setSite(e.target.value)}>{sites.map((s) => <option key={s.id} value={s.id}>{s.domain || s.name}</option>)}</select></label>
            <dl className="qf-dlg-stats"><div><dd>{pv.total}</dd><dt>질문</dt></div><div><dd>{pv.required}</dd><dt>필수</dt></div><div><dd>{pv.changed}</dd><dt>유형을 바꾼 질문</dt></div></dl>
            <ol className="qf-dlg-qs">{pv.questions.map((q, i) => {
              return <li key={q.key}><span>{i + 1}</span><div><b>{q.label}</b> <code>{q.key}</code>{q.required && <span className="qf-chip memo">필수</span>}{q.hidden && <span className="qf-chip">숨김</span>}
                {q.note ? <small>{q.note}</small> : q.options.length > 0 && <small>선택지 {q.options.length}개: {q.options.join(" · ")}</small>}</div><span className={`qf-chip qf-ty${q.note ? " memo" : ""}`}>{q.note ? "짧은 글로 바꿈" : KIND[q.kind]}</span></li>;
            })}</ol>
            {pv.warnings.length > 0 && <ul className="qf-dlg-warn">{pv.warnings.map((w) => <li key={`${w.row}${w.code}`}>{w.row}번째 줄: {w.text}</li>)}</ul>}
            <p className="qf-dlg-help">비공개 상태로 만들어요. 편집 화면에서 확인한 뒤 공개해 주세요. 응답은 응답 탭의 가져오기로 옮길 수 있어요.</p>
            {pv.total === 0 && <div className="qf-note warn" role="alert"><Icon name="info" /><span>질문이 한 줄도 없어요. 질문 열에 내용을 채운 파일을 올려 주세요</span></div>}
            {err && <div className="qf-note warn" role="alert"><Icon name="info" /><span>{err}</span></div>}
            <footer className="qf-dlg-foot"><button type="button" className="qf-btn outline" onClick={close}>취소</button><button type="button" className="qf-btn" disabled={busy || !title.trim() || pv.total === 0} onClick={make}>질문 {pv.total}개로 설문 만들기</button></footer>
          </div>
        )}
      </dialog>
    </div>
  );
}
