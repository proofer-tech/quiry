import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAccount } from "@/lib/console-auth";
import { contactDetail, membersOf, mergeCandidates, timeline } from "@/lib/console-data";
import { db } from "@/lib/db";
import ContactPanel from "@/components/console/ContactPanel";
import MergeButton from "@/components/console/MergeButton";
import { fmtDay, fmtFull, fmtTime, initial } from "@/components/console/fmt";
import Icon from "@/components/console/Icon";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { open: "진행 중", snoozed: "보류", closed: "종료" };

// 고객 상세: 이 고객의 모든 대화를 한 타임라인으로
export default async function ContactPage({ params }: { params: Promise<{ ws: string; id: string }> }) {
  const { ws, id } = await params;
  const ctx = await requireAccount(ws, `/console/${ws}/contacts/${id}`);
  if (!ctx.can("contact.read")) return <div className="q-card q-shell"><div className="q-empty-page">고객을 볼 권한이 없습니다.</div></div>;
  // 병합된 고객이면 최종 고객으로
  const m = await db().from("contacts").select("merged_into").eq("id", id).eq("workspace_id", ctx.workspace.id).maybeSingle();
  if (m.data?.merged_into) redirect(`/console/${ws}/contacts/${m.data.merged_into}`);
  const [contact, msgs, cands, members] = await Promise.all([contactDetail(ctx, id), timeline(ctx, id), mergeCandidates(ctx, id), membersOf(ctx)]);
  if (!contact) return <div className="q-card q-shell"><div className="q-empty-page">고객을 찾을 수 없습니다.</div></div>;
  const nameOf = (aid: string | null) => { const x = members.find((y) => y.id === aid); return x?.name ?? x?.email ?? "운영자"; };
  const convStatus = new Map(contact.conversations.map((c) => [c.id, c.status]));
  let lastDay = "";
  let lastConv = "";

  return (
    <div className="q-inbox">
      <div className="q-card main">
        <section className="q-conv" aria-label="고객 기록">
          <header className="q-conv-head">
            <Link href={`/console/${ws}/contacts`} className="q-btn ghost icon" aria-label="고객 목록으로"><Icon name="chevronLeft" /></Link>
            <h2>{contact.label}</h2>
            <span className="q-muted q-num">문의 {contact.conversations.length}건 · 메시지 {msgs.filter((x) => x.kind === "message").length}개</span>
          </header>

          {cands.length > 0 && (
            <div className="q-merge">
              <strong>같은 고객일 수 있습니다</strong>
              <p className="q-muted">같은 연락처를 남긴 다른 고객입니다. 합치면 대화와 기기, 연락처가 이 고객으로 옮겨지고 되돌릴 수 없습니다.</p>
              {cands.map((c) => (
                <div key={c.contact_id} className="q-merge-row">
                  <Link href={`/console/${ws}/contacts/${c.contact_id}`}>{c.name ?? c.value}</Link>
                  <span className="q-muted">{c.kind === "email" ? "이메일" : "휴대폰"} {c.value}</span>
                  {ctx.can("contact.merge") ? <MergeButton ws={ws} from={c.contact_id} into={contact.id} /> : <span className="q-muted end">병합 권한 없음</span>}
                </div>
              ))}
            </div>
          )}

          <div className="q-thread">
            {msgs.length === 0 && <p className="q-empty">볼 수 있는 대화가 없습니다</p>}
            {msgs.map((x) => {
              const day = fmtDay(x.created_at);
              const daySep = day !== lastDay; lastDay = day;
              const convSep = x.conversation_id !== lastConv; lastConv = x.conversation_id;
              const op = x.sender_type === "operator";
              const note = x.kind === "note";
              return (
                <div key={x.id} style={{ display: "contents" }}>
                  {daySep && <div className="q-marker sep">{day}</div>}
                  {convSep && (
                    <div className="q-marker"><Icon name="history" />
                      <Link href={`/console/${ws}/inbox?s=${convStatus.get(x.conversation_id) ?? "open"}&f=all&c=${x.conversation_id}`}>대화 열기</Link>
                      · {STATUS[convStatus.get(x.conversation_id) ?? ""] ?? ""} · 시작 {fmtFull(x.created_at)}
                    </div>
                  )}
                  {x.sender_type === "system" ? (
                    <div className="q-sys"><b>이관 기록</b>{x.body}</div>
                  ) : note ? (
                    <section className="q-memo" aria-label="내부 메모">
                      <span className="q-memo-head"><Icon name="lock" />내부 메모 · 고객에게 보이지 않아요 · {nameOf(x.sender_account_id)} <time dateTime={x.created_at}>{fmtTime(x.created_at)}</time></span>
                      <p>{x.body}</p>
                    </section>
                  ) : (
                    <div className={`q-msg${op ? " me" : ""}`}>
                      {!op && <span className="q-av sm" aria-hidden="true">{initial(contact.label)}</span>}
                      <div className="q-msg-body">
                        <div className="q-msg-meta"><b>{op ? nameOf(x.sender_account_id) : contact.label}</b><time dateTime={x.created_at} title={fmtFull(x.created_at)}>{fmtTime(x.created_at)}</time></div>
                        <div className="q-bubble">{x.body}</div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
      <div className="q-card q-panel-card keep">
        <ContactPanel ws={ws} contact={contact} canEdit={ctx.can("contact.edit")} canPii={ctx.can("contact.pii.read")}
          inboxHref={(c) => `/console/${ws}/inbox?f=all&s=${convStatus.get(c) ?? "open"}&c=${c}`} />
      </div>
    </div>
  );
}
