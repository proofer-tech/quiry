import Link from "next/link";
import ContactEditor from "./ContactEditor";
import { fmtFull, fmtShort } from "./fmt";

type Contact = {
  id: string; name: string | null; memo: string | null; label: string; external_id: string | null; last_seen_at: string | null; created_at: string; source: string;
  identities: { kind: string; display: string; verified_at: string | null }[];
  devices: { id: string; user_agent: string | null; last_active_at: string | null; panel_open: boolean }[];
  conversations: { id: string; status: string; last_message_at: string; last_message_preview: string | null }[];
};

export function deviceLabel(ua: string | null) {
  if (!ua) return "알 수 없는 기기";
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "기기";
  const br = /Edg\//.test(ua) ? "Edge" : /Whale/.test(ua) ? "Whale" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : /Firefox\//.test(ua) ? "Firefox" : "";
  return `${os}${br ? ` · ${br}` : ""}`;
}

const STATUS: Record<string, string> = { open: "진행 중", snoozed: "보류", closed: "종료" };

// 대화 오른쪽 고객 패널(채널톡 고객 정보 패널 배치)
export default function ContactPanel({ ws, contact, currentConversation, canEdit, canPii, inboxHref }: {
  ws: string; contact: Contact; currentConversation?: string; canEdit: boolean; canPii: boolean; inboxHref: (c: string) => string;
}) {
  return (
    <aside className="qc-side">
      <div className="qc-side-head">
        <span className="av lg">{contact.label.slice(0, 1).toUpperCase()}</span>
        <div>
          <strong>{contact.label}</strong>
          <small>{contact.last_seen_at ? `최근 접속 ${fmtShort(contact.last_seen_at)}` : "접속 기록 없음"}</small>
        </div>
      </div>
      <Link className="qc-link" href={`/console/${ws}/contacts/${contact.id}`}>고객 상세 보기</Link>

      <div className="qc-side-sec">
        <h3>연락처</h3>
        {contact.identities.length === 0 && <p className="qc-muted">남긴 연락처가 없습니다</p>}
        {contact.identities.map((i, n) => (
          <div key={n} className="qc-kv">
            <span>{i.kind === "email" ? "이메일" : "휴대폰"}</span>
            <span>{i.display} {i.verified_at ? <span className="qc-tag ok">확인됨</span> : <span className="qc-tag">미확인</span>}</span>
          </div>
        ))}
        {!canPii && contact.identities.length > 0 && <p className="qc-muted">개인정보 열람 권한이 없어 일부를 가렸습니다.</p>}
        {contact.external_id && <div className="qc-kv"><span>회원 ID</span><span>{contact.external_id}</span></div>}
      </div>

      <ContactEditor ws={ws} contactId={contact.id} name={contact.name} memo={contact.memo} canEdit={canEdit} />

      <div className="qc-side-sec">
        <h3>기기</h3>
        {contact.devices.length === 0 && <p className="qc-muted">기기 정보가 없습니다{contact.source === "channeltalk" ? " (채널톡 이관 고객)" : ""}</p>}
        {contact.devices.map((d) => (
          <div key={d.id} className="qc-kv">
            <span>{deviceLabel(d.user_agent)}</span>
            <span>{d.panel_open && d.last_active_at && Date.now() - new Date(d.last_active_at).getTime() < 45_000 ? <span className="qc-tag ok">보는 중</span> : fmtShort(d.last_active_at)}</span>
          </div>
        ))}
      </div>

      <div className="qc-side-sec">
        <h3>이 고객의 대화 ({contact.conversations.length})</h3>
        {contact.conversations.map((c) => (
          <Link key={c.id} href={inboxHref(c.id)} className={`qc-mini${c.id === currentConversation ? " on" : ""}`}>
            <span>{STATUS[c.status] ?? c.status}</span><span className="when">{fmtShort(c.last_message_at)}</span>
            <span className="pv">{c.last_message_preview ?? ""}</span>
          </Link>
        ))}
      </div>
      <p className="qc-muted" style={{ marginTop: 12 }}>처음 기록 {fmtFull(contact.created_at)}</p>
    </aside>
  );
}
