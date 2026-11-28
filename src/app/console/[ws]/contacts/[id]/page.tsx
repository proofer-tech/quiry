import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAccount } from "@/lib/console-auth";
import { contactDetail, membersOf, mergeCandidates, timeline } from "@/lib/console-data";
import { db } from "@/lib/db";
import ContactPanel from "@/components/console/ContactPanel";
import MergeButton from "@/components/console/MergeButton";
import { fmtDay, fmtFull, fmtTime } from "@/components/console/fmt";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { open: "진행 중", snoozed: "보류", closed: "종료" };

// 고객 상세: 이 고객의 모든 대화를 한 타임라인으로
export default async function ContactPage({ params }: { params: Promise<{ ws: string; id: string }> }) {
  const { ws, id } = await params;
  const ctx = await requireAccount(ws, `/console/${ws}/contacts/${id}`);
  if (!ctx.can("contact.read")) return <div className="qc-empty-page">고객을 볼 권한이 없습니다.</div>;
  // 병합된 고객이면 최종 고객으로
  const m = await db().from("contacts").select("merged_into").eq("id", id).eq("workspace_id", ctx.workspace.id).maybeSingle();
  if (m.data?.merged_into) redirect(`/console/${ws}/contacts/${m.data.merged_into}`);
  const [contact, msgs, cands, members] = await Promise.all([contactDetail(ctx, id), timeline(ctx, id), mergeCandidates(ctx, id), membersOf(ctx)]);
  if (!contact) return <div className="qc-empty-page">고객을 찾을 수 없습니다.</div>;
  const nameOf = (aid: string | null) => { const x = members.find((y) => y.id === aid); return x?.name ?? x?.email ?? "운영자"; };
  const convStatus = new Map(contact.conversations.map((c) => [c.id, c.status]));
  let lastDay = "";
  let lastConv = "";

  return (
    <div className="qc-contact">
      <section className="qc-conv">
        <header className="qc-conv-head">
          <div className="t">
            <Link href={`/console/${ws}/contacts`} className="qc-link">고객</Link>
            <strong>{contact.label}</strong>
            <small>대화 {contact.conversations.length}개 · 메시지 {msgs.filter((x) => x.kind === "message").length}개</small>
          </div>
        </header>

        {cands.length > 0 && (
          <div className="qc-merge">
            <strong>같은 고객일 수 있습니다</strong>
            <p className="qc-muted">같은 연락처를 남긴 다른 고객입니다. 합치면 대화와 기기, 연락처가 이 고객으로 옮겨집니다.</p>
            {cands.map((c) => (
              <div key={c.contact_id} className="qc-merge-row">
                <Link href={`/console/${ws}/contacts/${c.contact_id}`}>{c.name ?? c.value}</Link>
                <span className="qc-muted">{c.kind === "email" ? "이메일" : "휴대폰"} {c.value}</span>
                {ctx.can("contact.merge") ? <MergeButton ws={ws} from={c.contact_id} into={contact.id} /> : <span className="qc-muted">병합 권한 없음</span>}
              </div>
            ))}
          </div>
        )}

        <div className="qc-thread">
          {msgs.length === 0 && <p className="qc-empty">볼 수 있는 대화가 없습니다</p>}
          {msgs.map((x) => {
            const day = fmtDay(x.created_at);
            const daySep = day !== lastDay; lastDay = day;
            const convSep = x.conversation_id !== lastConv; lastConv = x.conversation_id;
            const op = x.sender_type === "operator";
            const note = x.kind === "note";
            return (
              <div key={x.id} className="qc-msg-wrap">
                {daySep && <div className="qc-day">{day}</div>}
                {convSep && (
                  <Link className="qc-conv-sep" href={`/console/${ws}/inbox?s=${convStatus.get(x.conversation_id) ?? "open"}&f=all&c=${x.conversation_id}`}>
                    대화 열기 · {STATUS[convStatus.get(x.conversation_id) ?? ""] ?? ""} · 시작 {fmtFull(x.created_at)}
                  </Link>
                )}
                {x.sender_type === "system" ? (
                  <div className="qc-sys"><span className="lbl">이관 기록</span>{x.body}</div>
                ) : (
                  <div className={`qc-msg ${op ? "op" : "ct"}${note ? " note" : ""}`}>
                    <span className="who">{note ? `내부 메모 · ${nameOf(x.sender_account_id)}` : op ? nameOf(x.sender_account_id) : contact.label}</span>
                    <div className="bubble">{x.body}</div>
                    <time title={fmtFull(x.created_at)}>{fmtTime(x.created_at)}</time>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
      <ContactPanel ws={ws} contact={contact} canEdit={ctx.can("contact.edit")} canPii={ctx.can("contact.pii.read")}
        inboxHref={(c) => `/console/${ws}/inbox?f=all&s=${convStatus.get(c) ?? "open"}&c=${c}`} />
    </div>
  );
}
