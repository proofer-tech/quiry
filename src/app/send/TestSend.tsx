"use client";
import { useRef, useState } from "react";
import Avatar from "@/components/console/Avatar";
import PopPanel from "@/components/PopPanel";
import type { AvatarFields } from "@/lib/avatar";
import { findMembers, TEST_SHOW, testRows } from "@/lib/send-test-pick";
import { testSendAction } from "./actions";

// 시험 발송(시안 NewsComposeTest): 받을 워크스페이스 멤버를 고른다. 크레딧은 빠지지 않는다.
export type TestMember = AvatarFields & { id: string; name: string | null; email: string };
const f = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

export default function TestSend({ T, ws, id, members, meId, open, onOpen, onClose, beforeSend, onSent }: {
  T: Record<string, string>; ws: string; id: string; members: TestMember[]; meId: string; open: boolean;
  onOpen: () => void; onClose: () => void; beforeSend: () => Promise<boolean>; onSent: (message: string) => void;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  return (
    <span className="sd-testw">
      <button ref={btn} type="button" className="sd-btn outline xs" aria-haspopup="dialog" aria-expanded={open} onClick={open ? onClose : onOpen}>{T.test}</button>
      {open && (
        <PopPanel kind="form" className="sd-test" label={T.test} title={T.test} closeLabel={T.testClose} onClose={onClose} trigger={() => btn.current}>
          <Body T={T} ws={ws} id={id} members={members} meId={meId} beforeSend={beforeSend} onSent={(m) => { onClose(); btn.current?.focus(); onSent(m); }} />
        </PopPanel>
      )}
    </span>
  );
}

// 창을 열 때마다 새로 만들어지므로 처음에는 늘 나만 골라져 있다
function Body({ T, ws, id, members, meId, beforeSend, onSent }: { T: Record<string, string>; ws: string; id: string; members: TestMember[]; meId: string; beforeSend: () => Promise<boolean>; onSent: (message: string) => void }) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(members.some((m) => m.id === meId) ? [meId] : []));
  const [q, setQ] = useState("");
  // 검색어가 없는 목록은 검색을 지울 때만 다시 짠다. 고를 때마다 순서가 바뀌면 누르던 줄이 움직이거나 사라진다
  const [base, setBase] = useState(() => testRows(members, meId, picked));
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const found = q.trim() ? findMembers(members, q) : null;
  const rows = found ? found.slice(0, TEST_SHOW) : base;
  const more = found ? found.length - rows.length : members.length - rows.length;

  const toggle = (mid: string) => { const next = new Set(picked); if (!next.delete(mid)) next.add(mid); setPicked(next); setErr(null); };
  const search = (v: string) => { setQ(v); if (!v.trim()) setBase(testRows(members, meId, picked)); };
  const send = async () => {
    if (busy) return;
    setBusy(true); setErr(null);
    const to = members.filter((m) => picked.has(m.id)).map((m) => m.email);
    try {
      if (!(await beforeSend())) return setErr(T.saveFail);
      const r = await testSendAction(ws, id, to);
      if (!r.ok) return setErr(r.code === "disabled" ? T.errDisabled : r.code === "not_member" ? T.testNotMember : r.code === "sender_required" || r.code === "domain_required" ? T[`err.${r.code}`] : T.errTest);
      onSent(r.sent < to.length ? f(T.testPartial, { n: to.length, sent: r.sent }) : to.length === 1 ? f(T.testSent, { to: to[0] }) : f(T.testSentMany, { n: to.length }));
    } catch { setErr(T.errTest); } finally { setBusy(false); }
  };

  return (
    <>
      <input className="sd-input sm" type="search" aria-label={T.testSearchLabel} placeholder={T.testSearch} value={q} onChange={(e) => search(e.target.value)} />
      <div className="sd-testl" role="group" aria-label={T.testList}>
        {rows.map((m) => (
          <label key={m.id} className="sd-testm">
            <input type="checkbox" checked={picked.has(m.id)} onChange={() => toggle(m.id)} />
            <Avatar who={m} label={m.name || m.email} />
            <span><b>{m.name || m.email}{m.id === meId && <span className="sd-chip">{T.testMe}</span>}</b><small>{m.email}</small></span>
          </label>
        ))}
      </div>
      {found && !found.length && <p className="sd-testq" role="status">{T.testNone}</p>}
      {more > 0 && <p className="sd-testq">{f(found ? T.testMoreFound : T.testMore, { n: more })}</p>}
      <p className="sd-testq">{T.testNote}</p>
      {err && <div className="sd-ferr" role="alert">{err}</div>}
      <div className="sd-testf"><button type="button" className="sd-btn xs" disabled={!picked.size} aria-disabled={busy || undefined} onClick={send}>{picked.size === 1 ? T.testSendOne : f(T.testSendTo, { n: picked.size })}</button></div>
    </>
  );
}
