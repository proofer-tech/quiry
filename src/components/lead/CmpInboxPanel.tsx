import Link from "next/link";
import ConversationFiles, { type FileAtt } from "../console/ConversationFiles";
import { ContactInfo, ContactMemo } from "../console/ContactEditor";
import Avatar from "../console/Avatar";
import Icon from "../console/Icon";
import { t, tn, type Locale } from "@/lib/i18n";
import { deviceLabel, fmtFull, fmtShort, initial } from "../console/fmt";

type Contact = {
  id: string; name: string | null; memo: string | null; label: string; external_id: string | null; last_seen_at: string | null; created_at: string; source: string; avatar_animal?: string | null; avatar_color?: string | null;
  identities: { kind: string; value: string; display: string; verified_at: string | null }[];
  devices: { id: string; user_agent: string | null; last_active_at: string | null; panel_open: boolean }[];
  conversations: { id: string; status: string; last_message_at: string; last_message_preview: string | null }[];
};
type ConvInfo = { widget: string | null; page: string | null; startedAt: string; assignee: string | null };

const STATUS: Record<string, string> = { open: "console.common.status.open", snoozed: "console.common.status.snoozed", closed: "console.common.status.closed" };
const path = (u: string | null) => { if (!u) return null; try { const x = new URL(u); return x.pathname + x.search || "/"; } catch { return u; } };

// lead 모듈이 제공하는 받은 문의 오른쪽 고객 정보(시안 CmpInboxPanel). 문의 화면이 불러 쓴다.
// 고객 정보 패널(채널톡 고객 패널 배치): 라벨 왼쪽, 값 오른쪽, 빈 값은 "없음"으로 자리를 지킨다.
export default function CmpInboxPanel({ ws, contact, currentConversation, conversation, canEdit, canPii, inboxHref, locale, files }: {
  files?: FileAtt[];
  locale: Locale; ws: string; contact: Contact; currentConversation?: string; conversation?: ConvInfo; canEdit: boolean; canPii: boolean; inboxHref: (c: string) => string;
}) {
  const email = contact.identities.filter((i) => i.kind === "email");
  const phone = contact.identities.filter((i) => i.kind !== "email");
  const others = contact.conversations.filter((c) => c.id !== currentConversation);
  const Ident = ({ list }: { list: Contact["identities"] }) => list.length ? (
    <>{list.map((i, n) => <span key={n} style={{ display: "inline-flex", alignItems: "center" }}>{i.display}{i.verified_at && <span className="q-ok-mark" aria-label={t(locale, "console.common.verified")}><Icon name="check" /></span>}</span>)}</>
  ) : <span className="q-none">{t(locale, "common.none")}</span>;

  return (
    <aside className="q-panel" aria-label={t(locale, "console.common.customerDetails")}>
      {(() => {
        const body = (<>
          <Avatar who={contact} label={contact.label} size="lg" />
          <div style={{ minWidth: 0 }}>
            <strong>{contact.label}</strong>
            <small>{tn(locale, "console.contactPanel.summary", contact.conversations.length, { date: fmtShort(contact.created_at, locale) })}</small>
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

      <ContactInfo ws={ws} contactId={contact.id} variant="panel" locale={locale} canEdit={canEdit} name={contact.name} userId={contact.external_id}
        email={canEdit && canPii ? { value: email[0]?.value ?? "", verified: !!email[0]?.verified_at } : undefined}
        phone={canEdit && canPii ? { value: phone[0]?.value ?? "", verified: !!phone[0]?.verified_at } : undefined}
        viewName={contact.name ?? <span className="q-none">{t(locale, "common.none")}</span>} viewEmail={<Ident list={email} />} viewPhone={<Ident list={phone} />}
        rest={<div className="q-kv"><dt>{t(locale, "console.common.lastSeen")}</dt><dd className="q-num">{contact.last_seen_at ? fmtShort(contact.last_seen_at, locale) : <span className="q-none">{t(locale, "common.none")}</span>}</dd></div>} />
      {!canPii && contact.identities.length > 0 && <p className="q-muted">{t(locale, "console.contactPanel.noPiiPermission")}</p>}

      {conversation && <>
        <h3>{t(locale, "console.contactPanel.thisConversation")}</h3>
        <dl style={{ margin: 0 }}>
          <div className="q-kv"><dt>{t(locale, "console.common.site")}</dt><dd>{conversation.widget ?? <span className="q-none">{t(locale, "common.none")}</span>}</dd></div>
          <div className="q-kv"><dt>{t(locale, "console.contactPanel.startPage")}</dt><dd title={conversation.page ?? undefined}>{path(conversation.page) ?? <span className="q-none">{t(locale, "common.none")}</span>}</dd></div>
          <div className="q-kv"><dt>{t(locale, "console.contactPanel.started")}</dt><dd className="q-num">{fmtFull(conversation.startedAt, locale)}</dd></div>
          <div className="q-kv"><dt>{t(locale, "console.common.assignee")}</dt><dd>{conversation.assignee ?? <span className="q-none">{t(locale, "common.none")}</span>}</dd></div>
        </dl>
      </>}

      {files && <ConversationFiles files={files} locale={locale} />}

      <ContactMemo ws={ws} contactId={contact.id} memo={contact.memo} canEdit={canEdit} locale={locale} variant="panel" />

      <h3>{t(locale, "console.contactPanel.devices")}</h3>
      {contact.devices.length === 0 && <p className="q-muted">{t(locale, "common.none")}</p>}
      <dl style={{ margin: 0 }}>
        {contact.devices.map((d) => (
          <div key={d.id} className="q-kv">
            <dt>{deviceLabel(d.user_agent, locale)}</dt>
            <dd className="q-num">{d.panel_open && d.last_active_at && Date.now() - new Date(d.last_active_at).getTime() < 45_000 ? <span className="q-chip success dot">{t(locale, "console.common.viewing")}</span> : fmtShort(d.last_active_at, locale)}</dd>
          </div>
        ))}
      </dl>

      <h3>{currentConversation ? tn(locale, "console.contactPanel.otherConversations", others.length) : tn(locale, "console.common.conversationCount", contact.conversations.length)}</h3>
      {(currentConversation ? others : contact.conversations).length === 0 && <p className="q-muted">{t(locale, "common.none")}</p>}
      {(currentConversation ? others : contact.conversations).map((c) => (
        <Link key={c.id} href={inboxHref(c.id)} className="q-mini">
          <b>{c.last_message_preview || t(locale, "console.common.noContent")}</b>
          <small>{STATUS[c.status] ? t(locale, STATUS[c.status]) : c.status} · {fmtShort(c.last_message_at, locale)}</small>
        </Link>
      ))}
    </aside>
  );
}
