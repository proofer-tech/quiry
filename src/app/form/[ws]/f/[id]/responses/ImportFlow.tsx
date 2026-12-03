"use client";
import Icon from "@/components/console/Icon";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

// 응답 가져오기 3단계(시안 FormResponsesImport, FormResponsesImportPreview): 템플릿과 올리기 -> 미리 보기 -> 반영.
// 서버는 /api/console/[ws]/import(kind=form_responses)의 preview, apply, cancel, undo 를 쓴다.
type Q = { key: string; label: string; kind: string; hidden: boolean };
type Summary = { rows: number; contacts_created: number; skipped: number; responses?: number; form_cols?: { mapped: string[]; unmapped: string[]; time: boolean }; first_resp?: { at: string; name: string | null; answers: { label: string; value: string }[] } };
type Preview = { token: string; file_name: string; summary: Summary; chunks: number; skips: { row: number; reason: string }[] };

const ERR: Record<string, string> = {
  plan_gone: "미리 보기가 만료됐어요. 파일을 다시 올려 주세요.", too_large: "파일이 너무 커요. 10MB까지 올릴 수 있어요.", forbidden: "이 설문의 응답을 가져올 권한이 없어요.",
  undo_expired: "되돌릴 수 있는 24시간이 지났어요.", undo_done: "이미 되돌렸어요.", order: "반영 순서가 맞지 않아요. 파일을 다시 올려 주세요.",
};
const KIND_VAL: Record<string, string> = { email: "이 열로 quiry 고객을 찾아 이어요. 없으면 새 고객", longtext: "글자, 줄바꿈 그대로", choice: "선택지 이름 그대로", multi: "선택지 이름, 여러 개면 | 로 나눠요" };

async function gzip(buf: ArrayBuffer): Promise<{ body: BodyInit; gz: boolean }> {
  if (typeof CompressionStream === "undefined") return { body: buf, gz: false };
  return { body: await new Response(new Blob([buf]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer(), gz: true };
}

export default function ImportFlow({ ws, formId, title, questions }: { ws: string; formId: string; title: string; questions: Q[] }) {
  const router = useRouter();
  const base = `/api/console/${ws}/import`;
  const dlg = useRef<HTMLDialogElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [pv, setPv] = useState<Preview | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  const fail = (code?: string, message?: string) => setError(message ?? (code && ERR[code]) ?? "가져오지 못했어요. 잠시 뒤에 다시 해 주세요.");
  const post = async (action: string, data: Record<string, unknown>) => {
    const r = await fetch(`${base}?action=${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
    return { ok: r.ok, j: await r.json().catch(() => ({})) as { import_id?: string; error?: string } };
  };

  async function onFile(f: File | undefined) {
    if (!f) return;
    setError(null);
    if (f.size > 10 * 1024 * 1024) return fail("too_large");
    setBusy("올리는 중이에요");
    try {
      const { body, gz } = await gzip(await f.arrayBuffer());
      const r = await fetch(`${base}?action=preview&kind=form_responses&form_id=${formId}&name=${encodeURIComponent(f.name)}`, { method: "POST", body, headers: gz ? { "x-gzip": "1" } : {} });
      const j = await r.json();
      if (!r.ok) return fail(j.error, j.message);
      setPv(j as Preview);
    } catch { fail(); } finally { setBusy(null); if (picker.current) picker.current.value = ""; }
  }

  async function close(cancel: boolean) {
    if (cancel && pv) await post("cancel", { token: pv.token }).catch(() => null);
    dlg.current?.close(); setPv(null); setError(null);
  }

  // 조각을 0번부터 차례로 보낸다. 실패한 조각은 몇 번 다시 보낸다(서버가 같은 조각의 재전송은 한 번만 반영한다)
  async function apply() {
    if (!pv) return;
    setError(null);
    const total = Math.max(pv.chunks, 1);
    let importId: string | null = null;
    for (let n = 0; n < total; n++) {
      setBusy(`반영하는 중이에요 (${n + 1}/${total})`);
      let res: { ok: boolean; j: { import_id?: string; error?: string } } | null = null;
      for (let i = 0; i < 4 && !res?.ok; i++) {
        res = await post("apply", { token: pv.token, n, import_id: importId }).catch(() => null) ?? { ok: false, j: {} };
        if (!res.ok && res.j.error && res.j.error !== "server_error") break;
      }
      if (!res?.ok) { setBusy(null); return fail(res?.j.error); }
      importId = res.j.import_id ?? importId;
    }
    setBusy(null);
    await close(false);
    router.refresh();
  }

  const s = pv?.summary;
  const n = s?.responses ?? 0;
  return (
    <>
      <button type="button" className="qe-btn ghost" onClick={() => dlg.current?.showModal()}><Icon name="upload" />가져오기</button>
      <dialog ref={dlg} className="ip-dlg" aria-labelledby="ip-title" onCancel={(e) => { e.preventDefault(); void close(true); }}>
        <header className="ip-head"><h2 id="ip-title">응답 가져오기</h2><button type="button" className="ip-x" aria-label="닫기" onClick={() => close(true)}>×</button></header>
        {!pv || !s ? (
          <>
            <p className="ip-lead">다른 설문 도구에서 받던 응답을 이 설문으로 옮겨요. 이 설문의 템플릿에 맞춰 채운 CSV를 올려 주세요.</p>
            <div className="tpl">
              <div className="tpl-h"><b>{title} 템플릿</b><a className="qe-btn outline xs" href={`${base}?template=form_responses&form_id=${formId}`}><Icon name="download" />템플릿 받기</a></div>
              <table>
                <thead><tr><th>열</th><th>넣는 값</th></tr></thead>
                <tbody>
                  <tr><td>제출 시각</td><td className="v"><code>2026-11-27 13:52</code> 비우면 가져온 시각</td></tr>
                  {questions.map((k) => (
                    <tr key={k.key}><td>{k.label || k.key}<span className="k">{k.key}</span>{k.kind === "email" && <span className="need" aria-label="고객 연결">*</span>}</td><td className="v">{KIND_VAL[k.kind] ?? (k.hidden ? "숨긴 질문도 넣을 수 있어요" : "글자")}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className={`drop${over ? " over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void onFile(e.dataTransfer.files[0]); }}>
              <span aria-hidden="true"><Icon name="upload" /></span>
              <b>{busy ?? <>CSV 파일을 여기로 끌어 오거나 <button type="button" className="link" onClick={() => picker.current?.click()}>골라 주세요</button></>}</b>
              <span>머리글은 질문 이름이나 키 둘 다 돼요. 한 번에 5,000줄, 10MB까지</span>
              <input ref={picker} type="file" accept=".csv,text/csv" hidden onChange={(e) => onFile(e.target.files?.[0])} />
            </div>
            <p className="ip-note">고르기 질문은 선택지 이름 그대로, 여러 개면 <code>|</code> 로 나눠요. 질문에 없는 열은 건너뛰니 질문을 먼저 맞춰 두세요. &apos;(예시)&apos;로 시작하는 줄은 읽지 않아요.</p>
            {error && <p className="ip-err-t" role="alert">{error}</p>}
            <div className="ip-acts"><button type="button" className="qe-btn outline" onClick={() => close(true)}>닫기</button></div>
          </>
        ) : (
          <>
            <div className="ip-file"><b>{pv.file_name}</b><span className="qf-num">{s.rows + 1}줄</span><button type="button" className="link" disabled={!!busy} onClick={async () => { await post("cancel", { token: pv.token }).catch(() => null); setPv(null); }}>다른 파일 올리기</button></div>
            <div className="ip-sum">
              <div><b>{n}</b><span>응답</span></div>
              <div><b>{s.contacts_created}</b><span>새 고객</span></div>
              {/* ponytail: 이어진 고객은 응답 수에서 새 고객을 뺀 값. 한 고객의 응답이 여럿이면 실제보다 크다. 정확히 세려면 계획에 고객 수를 담는다 */}
              <div><b>{Math.max(0, n - s.contacts_created)}</b><span>이어진 고객</span></div>
              <div className={s.skipped ? "warn" : undefined}><b>{s.skipped}</b><span>건너뛸 줄</span></div>
            </div>
            {s.form_cols && (
              <div className="ip-map" aria-label="맞춘 열">
                {s.form_cols.time && <span className="chip ok">제출 시각</span>}
                {s.form_cols.mapped.map((m) => <span key={m} className="chip ok">{m}</span>)}
                {s.form_cols.unmapped.map((u) => <span key={u} className="chip">{u} · 질문에 없어 건너뜀</span>)}
              </div>
            )}
            {s.first_resp && (
              <div className="ip-resp">
                <div className="ip-conv-h"><b>첫 응답 미리 보기</b><span>{s.first_resp.at}{s.first_resp.name ? ` · ${s.first_resp.name}` : ""}</span></div>
                <dl>{s.first_resp.answers.map((a) => <><dt key={`t${a.label}`}>{a.label}</dt><dd key={`d${a.label}`}>{a.value}</dd></>)}</dl>
              </div>
            )}
            {s.skipped > 0 && (
              <>
                <table className="ip-err">
                  <thead><tr><th>줄</th><th>건너뛰는 이유</th></tr></thead>
                  <tbody>{pv.skips.map((k) => <tr key={k.row}><td>{k.row}</td><td>{k.reason}</td></tr>)}</tbody>
                </table>
                <a className="ip-more" href={`${base}?skips=${pv.token}`} download>건너뛸 줄 {s.skipped}개를 CSV로 받기</a>
              </>
            )}
            <p className="ip-note">가져온 응답은 응답 표에 &apos;가져옴&apos; 표시와 함께 원래 제출 시각으로 들어가요. 대화를 열지 않고, 알림, 웹훅, 답장 메일도 보내지 않아요. 답장이 필요하면 응답에서 &apos;대화 열기&apos;를 눌러 주세요. 24시간 안에는 되돌릴 수 있어요.</p>
            {error && <p className="ip-err-t" role="alert">{error}</p>}
            <div className="ip-acts"><button type="button" className="qe-btn outline" disabled={!!busy} onClick={() => close(true)}>취소</button><button type="button" className="qe-btn" disabled={!!busy || n === 0} onClick={apply}>{busy ?? `응답 ${n}개 가져오기`}</button></div>
          </>
        )}
      </dialog>
    </>
  );
}

// 반영 직후 응답 표 위의 되돌리기 띠(시안 FormResponsesImported)
export function ImportedBand({ ws, importId, text, until }: { ws: string; importId: string; text: string; until: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function undo() {
    if (!window.confirm("이 파일에서 가져온 응답을 모두 지울까요? 새로 만든 고객도 함께 지워져요.")) return;
    setBusy(true); setError(null);
    const r = await fetch(`/api/console/${ws}/import?action=undo`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ import_id: importId }) }).catch(() => null);
    const j = await r?.json().catch(() => ({})) as { error?: string } | undefined;
    setBusy(false);
    if (!r?.ok) return setError((j?.error && ERR[j.error]) || "되돌리지 못했어요. 잠시 뒤에 다시 해 주세요.");
    router.refresh();
  }
  return (
    <div className="impd" role="status"><Icon name="tick" /><span>{text}</span><small>{until}까지</small><button type="button" disabled={busy} onClick={undo}>되돌리기</button>{error && <em role="alert">{error}</em>}</div>
  );
}

// 가져온 응답의 대화 칸(시안 FormResponsesImported): 누르면 그 고객과 대화를 열고 인박스로 간다
export function OpenConv({ ws, responseId, inbox, cls = "opc", label = "대화 열기" }: { ws: string; responseId: string; inbox: string; cls?: string; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function open() {
    setBusy(true); setError(null);
    const r = await fetch(`/api/console/${ws}/form-response-open`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ response_id: responseId }) }).catch(() => null);
    const j = await r?.json().catch(() => ({})) as { conversation_id?: string; error?: string } | undefined;
    if (r?.ok && j?.conversation_id) { window.location.href = `${inbox}${j.conversation_id}`; return; }
    setBusy(false);
    setError(j?.error === "no_contact" ? "고객에 이어지지 않은 응답이에요" : "대화를 열지 못했어요");
  }
  return <><button type="button" className={cls} disabled={busy} onClick={open}>{label}</button>{error && <span className="dim opc-e" role="alert"> {error}</span>}</>;
}
