import Link from "next/link";
import { redirect } from "next/navigation";
import { OPERATOR_EMAIL, requireAdmin } from "@/lib/admin-auth";
import { getConversation, markRead, replyAsOperator, setStatus } from "@/lib/service";
import AutoRefresh from "../AutoRefresh";

export const dynamic = "force-dynamic";

const when = (iso: string) =>
  new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", year: "2-digit", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });

export default async function Detail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ m?: string; e?: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  const { conversation: c, contact, messages } = await getConversation(id);
  if (c.unread) await markRead(id);

  async function reply(form: FormData) {
    "use server";
    await requireAdmin();
    let to = `/admin/${id}`;
    try {
      const r = await replyAsOperator(id, String(form.get("body") ?? ""), OPERATOR_EMAIL());
      to += r.mailed ? "?m=1" : "";
    } catch (e) {
      to += `?e=${encodeURIComponent((e as Error).message.slice(0, 120))}`;
    }
    redirect(to);
  }
  async function toggle() {
    "use server";
    await requireAdmin();
    await setStatus(id, c.status === "open" ? "closed" : "open");
    redirect(`/admin/${id}`);
  }

  return (
    <main className="admin">
      <AutoRefresh unread={0} every={10000} />
      <div className="admin-top">
        <h1><Link href="/admin" style={{ textDecoration: "none", color: "var(--sub)" }}>문의</Link> / {contact.name || contact.email || "이름 없음"}</h1>
        <form action={toggle}><button className="btn ghost">{c.status === "open" ? "종료하기" : "다시 열기"}</button></form>
      </div>
      <div className="detail">
        <section>
          <div className="thread">
            {!c.has_full_history && <p className="notice">채널톡 무료 플랜에서 본문을 열 수 없던 대화라 마지막 메시지만 옮겨 왔습니다.</p>}
            {messages.map((m) =>
              m.sender === "system" ? (
                <div key={m.id} className="sys">{m.body}</div>
              ) : (
                <div key={m.id} className={`bubble ${m.sender === "contact" ? "them" : "me"}`}>
                  {m.body}
                  <time>{when(m.created_at)}{m.emailed_at ? " · 메일 발송" : ""}</time>
                </div>
              ),
            )}
          </div>
          {c.source === "quiry" ? (
            <form className="reply" action={reply}>
              <textarea className="field" name="body" placeholder="답장 내용. 방문자가 위젯을 닫았으면 메일로도 보냅니다" required />
              <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <span className="notice">
                  {sp.m && "메일로도 보냈습니다. "}
                  {sp.e && <span className="err">{sp.e}</span>}
                </span>
                <button className="btn">보내기</button>
              </div>
            </form>
          ) : (
            <p className="notice" style={{ marginTop: 12 }}>채널톡에서 옮겨 온 대화입니다. 답장은 메일({contact.email ?? "주소 없음"})로 직접 보내 주세요.</p>
          )}
        </section>
        <aside className="side">
          <dl style={{ margin: 0 }}>
            <dt>이메일</dt><dd>{contact.email ?? "-"}</dd>
            <dt>이름</dt><dd>{contact.name ?? "-"}</dd>
            {contact.mobile && (<><dt>전화</dt><dd>{contact.mobile}</dd></>)}
            {contact.external_id && (<><dt>회원 ID</dt><dd>{contact.external_id}</dd></>)}
            <dt>사이트</dt><dd>{c.site ?? "-"}{c.spot ? ` · ${c.spot}` : ""}</dd>
            <dt>유입 페이지</dt><dd>{c.page_url ? <a href={c.page_url} target="_blank" rel="noreferrer">{c.page_url}</a> : "-"}</dd>
            <dt>시작</dt><dd>{when(c.created_at)}</dd>
            <dt>상태</dt><dd>{c.status === "open" ? "진행 중" : "종료"}</dd>
            <dt>방문자 최근 접속</dt><dd>{contact.last_seen_at ? when(contact.last_seen_at) : "-"}</dd>
          </dl>
        </aside>
      </div>
    </main>
  );
}
