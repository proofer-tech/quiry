// 고객 상세의 "발송 메일·문자 받기"(시안 NewsSubscribers). 연동에서 센드를 켠 워크스페이스에만 보인다.
// 고객이 수신 거부 링크나 080 번호로 바꾼 값이라 멤버는 읽기만 한다. 문의 답변 알림과 별개의 값이다.
type Row = { on: boolean; date: string; via: string };
export default function ContactSendPrefs({ mail, sms, T }: { mail: Row; sms: Row; T: Record<string, string> }) {
  return (
    <section className="q-cd-notify">
      <h2 className="q-cd-h">{T.title}</h2>
      {([["mail", mail], ["sms", sms]] as const).map(([k, v]) => (
        <div key={k} className={`q-cd-nrow${v.on ? "" : " no"}`}>
          <span className="tx">
            <b>{T[k]}</b>
            <small>{v.on ? T[`${k}OnHelp`] : [v.date, v.via].filter(Boolean).join(" ")}</small>
          </span>
          <span className={`q-chip dot ${v.on ? "success" : "danger"}`}>{v.on ? T.chipOn : T.chipOff}</span>
        </div>
      ))}
      <p className="q-muted">{T.note}</p>
    </section>
  );
}
