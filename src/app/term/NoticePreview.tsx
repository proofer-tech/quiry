"use client";

import { useState, useTransition } from "react";
import { previewNoticeAction } from "./actions";
import type { NoticePreview as Pv } from "@/lib/term-notify";
import type { Run } from "@/lib/send-blocks";
import { NOTICE_REASONS, REASON_MAX } from "@/lib/term-notice-rule";

// 보내기 전 미리보기. 서버가 실제 메일과 같은 재료로 만든 제목, 본문, 보내는 사람, 받는 사람 수를 보여 준다. 저장하거나 보내지 않는다.
export type PvT = Record<"open" | "busy" | "subject" | "from" | "to" | "toV" | "none" | "fail" | "foot" | "label", string>;
const R = ({ r }: { r: Run[] }) => <>{r.map((x, i) => (x.href ? <a key={i} className="l" href={x.href} target="_blank" rel="noopener">{x.text}</a> : <span key={i}>{x.text}</span>))}</>;

// 바뀐 이유 고르기. 고르면 고지 메일에 한 문장이 들어간다. 직접 쓰기만 글 칸을 연다
export type WhyT = Record<"label" | "none" | "ph" | (typeof NOTICE_REASONS)[number], string>;
export function ReasonField({ value, onChange, T }: { value: { code: string; text: string }; onChange: (v: { code: string; text: string }) => void; T: WhyT }) {
  return (
    <label className="td-f"><span>{T.label}</span>
      <select className="sd-input" value={value.code} onChange={(e) => onChange({ ...value, code: e.target.value })}>
        <option value="">{T.none}</option>
        {NOTICE_REASONS.map((c) => <option key={c} value={c}>{T[c]}</option>)}
      </select>
      {value.code === "custom" && <input className="sd-input" aria-label={T.custom} maxLength={REASON_MAX} value={value.text} placeholder={T.ph} onChange={(e) => onChange({ ...value, text: e.target.value })} required />}
    </label>
  );
}
// 서버에 넘길 값: 직접 쓰기가 아니면 써 둔 글은 버린다
export const reasonInput = (v: { code: string; text: string }) => ({ code: v.code, text: v.code === "custom" ? v.text : "" });

export default function NoticePreview({ ws, textId, message, reason, effectiveOn, T, lang }: { ws: string; textId: string; message: string; reason?: { code: string; text: string }; effectiveOn?: string; T: PvT; lang: string }) {
  const [pv, setPv] = useState<Pv | null>(null), [bad, setBad] = useState(false), [busy, run] = useTransition();
  const load = () => run(async () => { setBad(false); const r = await previewNoticeAction(ws, textId, message, effectiveOn, reason); if (r.ok) setPv(r.preview); else { setPv(null); setBad(true); } });
  const who = pv ? [pv.from.name, pv.from.address ?? pv.from.site].filter(Boolean).join(" ") : "";
  return (
    <div className="td-pvbox">
      <button type="button" className="sd-btn outline xs" disabled={busy} onClick={load}>{busy ? T.busy : T.open}</button>
      {bad && <p className="td-err" role="alert">{T.fail}</p>}
      {pv && (
        <div aria-label={T.label}>
          <dl className="td-math">
            <div><dt>{T.subject}</dt><dd>{pv.subject}</dd></div>
            <div><dt>{T.from}</dt><dd>{who}</dd></div>
            <div><dt>{T.to}</dt><dd className="sd-num">{T.toV.replace("{n}", pv.recipients.toLocaleString(lang === "en" ? "en-US" : "ko-KR"))}</dd></div>
          </dl>
          <div className="td-nt-pv">
            {!message.trim() && <p className="sd-muted">{T.none}</p>}
            {pv.blocks.map((b, i) => b.type === "ul" ? <ul key={i}>{b.items.map((it, j) => <li key={j}><R r={it} /></li>)}</ul> : "runs" in b ? <p key={i}><R r={b.runs} /></p> : null)}
          </div>
          <p className="td-tiny">{T.foot}</p>
        </div>)}
    </div>
  );
}
