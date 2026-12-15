"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const POLL_MS = 5000;
const fill = (s: string, v: Record<string, number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k]));

// 보내는 중 진행 카드. 마운트된 동안(= status sending 일 때만) 5초마다 서버 컴포넌트를 다시 읽는다.
// 다 보내면 서버가 이 컴포넌트를 그리지 않으므로 언마운트되며 타이머와 리스너가 정리된다.
export function SendingWatch({ sent, total, bounced, T }: { sent: number; total: number; bounced: number; T: Record<string, string> }) {
  const router = useRouter();
  const [ago, setAgo] = useState(0);
  // 새 값이 도착하면(props 변경) "방금"으로 되돌린다
  useEffect(() => { setAgo(0); }, [sent, total, bounced]);
  useEffect(() => {
    let poll: ReturnType<typeof setInterval> | undefined;
    let tick: ReturnType<typeof setInterval> | undefined;
    const stop = () => { clearInterval(poll); clearInterval(tick); poll = tick = undefined; };
    const start = () => {
      stop();
      poll = setInterval(() => router.refresh(), POLL_MS);
      tick = setInterval(() => setAgo((n) => n + 1), 1000);
    };
    const onVis = () => {
      if (document.hidden) stop();
      else { router.refresh(); setAgo(0); start(); }
    };
    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVis);
    return () => { stop(); document.removeEventListener("visibilitychange", onVis); };
  }, [router]);
  const v = { sent, total };
  const [head, tail] = T.progSent.split("{sent}");
  const pct = total > 0 ? Math.min(100, (sent / total) * 100) : 0;
  return (
    <div className="sd-prog" role="status" aria-live="polite">
      <div className="l1">
        <b>{head}<em>{sent.toLocaleString()}</em>{fill(tail, v)}</b>
        <small><i aria-hidden="true" />{T.progPoll} · {ago < 2 ? T.progNow : fill(T.progAgo, { n: ago })}</small>
      </div>
      <div className="track" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={sent} aria-label={fill(T.progAria, v)}><span style={{ width: `${pct}%` }} /></div>
      <div className="l2">
        <span>{fill(T.progLeft, { n: Math.max(0, total - sent) })}</span>
        <span>{fill(T.progBounced, { n: bounced })}</span>
        <span className="sep">{T.progNote}</span>
      </div>
    </div>
  );
}
