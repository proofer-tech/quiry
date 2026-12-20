import { t, type Locale } from "@/lib/i18n";
import { SEND_ROUTES } from "@/lib/send-routes";

// 발송 시작하기 5단계(시안 SendStart). 1, 2단계 완료는 도메인 표와 보내는 사람 상태에서 읽고, 3~5단계는 약관과 동의 화면이 생기기 전이라 아직으로 둔다.
// ponytail: 5단계 확인 저장은 하위 티켓. 지금은 눌러지지 않는 자리만 둔다.
export type StartState = { slug: string; domain: { name: string; at: string | null } | null; senders: string[]; partner: boolean; auto: { notice: boolean; reconfirm: boolean } };
const Check = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>;
const p2 = (n: number) => String(n).padStart(2, "0");
const mmdd = (iso: string) => { const d = new Date(iso); return `${d.getMonth() + 1}. ${d.getDate()} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };

export default function SendStart({ L, s }: { L: Locale; s: StartState }) {
  const T = (k: string, v?: Record<string, string>) => t(L, `send.start.${k}`, v);
  const done = [!!s.domain, s.senders.length > 0, false, false, false];
  const now = done.indexOf(false);
  const cls = (i: number) => `q-step${done[i] ? " done" : i === now ? " now" : ""}`;
  const num = (i: number) => <span className="q-sn">{done[i] ? <Check /> : i + 1}</span>;
  const term = <span className="q-chip q-term-chip">{T("termChip")}</span>;
  return (
    <>
      <header className="q-head"><div style={{ maxWidth: "none" }}><h1>{T("title")}</h1><p className="q-muted">{T("lead")}</p></div></header>
      <ol className="q-steps">
        <li className={cls(0)}>{num(0)}<div className="q-sb"><h3>{T("s1.title")}</h3><p className="q-muted">{s.domain ? T("s1.done", { domain: s.domain.name, at: s.domain.at ? mmdd(s.domain.at) : "" }) : T("s1.todo")}</p></div>
          <div className="q-sa"><a className="q-btn outline xs" href={SEND_ROUTES.domains(s.slug)}>{T("s1.go")}</a></div></li>
        <li className={cls(1)}>{num(1)}<div className="q-sb"><h3>{T("s2.title")}</h3><p className="q-muted">{s.senders.length ? T("s2.done", { names: s.senders.join(" · ") }) : T("s2.todo")}</p></div>
          <div className="q-sa"><a className="q-btn outline xs" href={SEND_ROUTES.senders(s.slug)}>{T("s2.go")}</a></div></li>
        <li className={cls(2)}>{num(2)}<div className="q-sb"><h3>{T("s3.title")} {term}</h3><p className="q-muted">{T("s3.body")}</p></div>
          <div className="q-sa"><a className={`q-btn xs${done[2] ? " outline" : ""}`} href={SEND_ROUTES.termItem(s.slug)}>{T("s3.go")}</a></div></li>
        <li className={cls(3)}>{num(3)}<div className="q-sb"><h3>{T("s4.title")} {term} {!s.partner && <span className="q-partner">Business</span>}</h3><p className="q-muted">{T(s.partner ? "s4.bodyPartner" : "s4.body")}</p><span className="q-ctl"><span className={`q-chip ${s.auto.notice ? "success" : "memo"}`}>{T("s4.notice")} · {T(s.auto.notice ? "on" : "off")}</span><span className={`q-chip ${s.auto.reconfirm ? "success" : "memo"}`}>{T("s4.reconfirm")} · {T(s.auto.reconfirm ? "on" : "off")}</span></span></div>
          <div className="q-sa"><a className="q-btn outline xs" href={SEND_ROUTES.termAuto(s.slug)}>{T("s4.go")}</a></div></li>
        <li className={cls(4)}>{num(4)}<div className="q-sb"><h3>{T("s5.title")}</h3>
          <div className="q-note">{T("s5.note")}</div>
          <label className="q-agree"><input type="checkbox" disabled /><span>{T("s5.agree1")} <a className="q-link" href={SEND_ROUTES.terms11}>{T("s5.terms")}</a>{T("s5.agree2")}</span></label>
          <p className="q-tiny">{T("s5.foot")}</p></div>
          <div className="q-sa"><button type="button" className="q-btn xs" disabled>{T("s5.go")}</button></div></li>
      </ol>
    </>
  );
}
