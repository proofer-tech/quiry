"use client";

import { useState, useTransition } from "react";
import { previewNoticeAction } from "./actions";
import type { NoticePreview as Pv } from "@/lib/term-notify";
import type { Run } from "@/lib/send-blocks";

// 보내기 전 미리보기. 서버가 실제 메일과 같은 재료로 만든 제목, 본문, 보내는 사람, 받는 사람 수를 보여 준다. 저장하거나 보내지 않는다.
export type PvT = Record<"open" | "busy" | "subject" | "from" | "to" | "toV" | "none" | "fail" | "foot" | "label", string>;
const R = ({ r }: { r: Run[] }) => <>{r.map((x, i) => (x.href ? <a key={i} className="l" href={x.href} target="_blank" rel="noopener">{x.text}</a> : <span key={i}>{x.text}</span>))}</>;

export default function NoticePreview({ ws, textId, message, effectiveOn, T, lang }: { ws: string; textId: string; message: string; effectiveOn?: string; T: PvT; lang: string }) {
  const [pv, setPv] = useState<Pv | null>(null), [bad, setBad] = useState(false), [busy, run] = useTransition();
  const load = () => run(async () => { setBad(false); const r = await previewNoticeAction(ws, textId, message, effectiveOn); if (r.ok) setPv(r.preview); else { setPv(null); setBad(true); } });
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
