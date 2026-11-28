import Link from "next/link";
import ContactEditor from "./ContactEditor";
import Icon from "./Icon";
import { fmtFull, fmtShort, initial } from "./fmt";

type Contact = {
  id: string; name: string | null; memo: string | null; label: string; external_id: string | null; last_seen_at: string | null; created_at: string; source: string;
  identities: { kind: string; display: string; verified_at: string | null }[];
  devices: { id: string; user_agent: string | null; last_active_at: string | null; panel_open: boolean }[];
  conversations: { id: string; status: string; last_message_at: string; last_message_preview: string | null }[];
};
type ConvInfo = { widget: string | null; page: string | null; startedAt: string; assignee: string | null };

export function deviceLabel(ua: string | null) {
  if (!ua) return "알 수 없는 기기";
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "기기";
  const br = /Edg\//.test(ua) ? "Edge" : /Whale/.test(ua) ? "Whale" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : /Firefox\//.test(ua) ? "Firefox" : "";
  return `${os}${br ? ` · ${br}` : ""}`;
}

const STATUS: Record<string, string> = { open: "진행 중", snoozed: "보류", closed: "종료" };
const path = (u: string | null) => { if (!u) return null; try { const x = new URL(u); return x.pathname + x.search || "/"; } catch { return u; } };

// 고객 정보 패널(채널톡 고객 패널 배치): 라벨 왼쪽, 값 오른쪽, 빈 값은 "없음"으로 자리를 지킨다.
export default function ContactPanel({ ws, contact, currentConversation, conversation, canEdit, canPii, inboxHref }: {
  ws: string; contact: Contact; currentConversation?: string; conversation?: ConvInfo; canEdit: boolean; canPii: boolean; inboxHref: (c: string) => string;
}) {
  const email = contact.identities.filter((i) => i.kind === "email");
  const phone = contact.identities.filter((i) => i.kind !== "email");
  const others = contact.conversations.filter((c) => c.id !== currentConversation);
  const Ident = ({ list }: { list: Contact["identities"] }) => list.length ? (
    <>{list.map((i, n) => <span key={n} style={{ display: "inline-flex", alignItems: "center" }}>{i.display}{i.verified_at && <span className="q-ok-mark" aria-label="확인됨"><Icon name="check" /></span>}</span>)}</>
  ) : <span className="q-none">없음</span>;

  return (
    <aside className="q-panel" aria-label="고객 정보">
      {(() => {
        const body = (<>
          <span className="q-av lg" aria-hidden="true">{initial(contact.label)}</span>
          <div style={{ minWidth: 0 }}>
            <strong>{contact.label}</strong>
            <small>문의 {contact.conversations.length}건 · 처음 {fmtShort(contact.created_at)}</small>
          </div>
        </>);
        // 고객 상세 화면 안에서는 자기 자신으로 가는 링크가 되므로 문의 화면에서만 건다.
        return currentConversation ? (
          <Link className="q-panel-head" href={`/console/${ws}/contacts/${contact.id}`}>
            {body}
            <svg className="q-panel-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
          </Link>
        ) : <div className="q-panel-head">{body}</div>;
      })()}

      <h3>연락처</h3>
      <dl style={{ margin: 0 }}>
        <div className="q-kv"><dt>이메일</dt><dd><Ident list={email} /></dd></div>
        <div className="q-kv"><dt>휴대폰</dt><dd><Ident list={phone} /></dd></div>
        {contact.external_id && <div className="q-kv"><dt>회원 ID</dt><dd>{contact.external_id}</dd></div>}
        <div className="q-kv"><dt>최근 접속</dt><dd className="q-num">{contact.last_seen_at ? fmtShort(contact.last_seen_at) : <span className="q-none">없음</span>}</dd></div>
      </dl>
      {!canPii && contact.identities.length > 0 && <p className="q-muted">개인정보 열람 권한이 없어요.</p>}

      {conversation && <>
        <h3>이 문의</h3>
        <dl style={{ margin: 0 }}>
          <div className="q-kv"><dt>위젯</dt><dd>{conversation.widget ?? <span className="q-none">없음</span>}</dd></div>
          <div className="q-kv"><dt>시작 페이지</dt><dd title={conversation.page ?? undefined}>{path(conversation.page) ?? <span className="q-none">없음</span>}</dd></div>
          <div className="q-kv"><dt>시작</dt><dd className="q-num">{fmtFull(conversation.startedAt)}</dd></div>
          <div className="q-kv"><dt>담당자</dt><dd>{conversation.assignee ?? <span className="q-none">없음</span>}</dd></div>
        </dl>
      </>}

      <ContactEditor ws={ws} contactId={contact.id} name={contact.name} memo={contact.memo} canEdit={canEdit} />

      <h3>기기</h3>
      {contact.devices.length === 0 && <p className="q-muted">없음</p>}
      <dl style={{ margin: 0 }}>
        {contact.devices.map((d) => (
          <div key={d.id} className="q-kv">
            <dt>{deviceLabel(d.user_agent)}</dt>
            <dd className="q-num">{d.panel_open && d.last_active_at && Date.now() - new Date(d.last_active_at).getTime() < 45_000 ? <span className="q-chip success dot">보는 중</span> : fmtShort(d.last_active_at)}</dd>
          </div>
        ))}
      </dl>

      <h3>{currentConversation ? `다른 문의 ${others.length}건` : `문의 ${contact.conversations.length}건`}</h3>
      {(currentConversation ? others : contact.conversations).length === 0 && <p className="q-muted">없음</p>}
      {(currentConversation ? others : contact.conversations).map((c) => (
        <Link key={c.id} href={inboxHref(c.id)} className="q-mini">
          <b>{c.last_message_preview || "내용 없음"}</b>
          <small>{STATUS[c.status] ?? c.status} · {fmtShort(c.last_message_at)}</small>
        </Link>
      ))}
      {currentConversation && <Link className="q-btn outline" href={`/console/${ws}/contacts/${contact.id}`} style={{ marginTop: 12 }}>고객 상세 보기</Link>}
    </aside>
  );
}
