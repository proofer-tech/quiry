import Link from "next/link";
import { redirect } from "next/navigation";
import { endSession, requireAdmin } from "@/lib/admin-auth";
import { listConversations, unreadCount } from "@/lib/service";
import AutoRefresh from "./AutoRefresh";

export const dynamic = "force-dynamic";

const STATUSES = [
  ["open", "진행 중"],
  ["closed", "종료"],
  ["all", "전체"],
] as const;

async function logout() {
  "use server";
  await endSession();
  redirect("/admin/login");
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", year: "2-digit", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });

export default async function Admin({ searchParams }: { searchParams: Promise<{ s?: string; site?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const status = (["open", "closed", "all"].includes(sp.s ?? "") ? sp.s : "open") as "open" | "closed" | "all";
  const [rows, unread] = await Promise.all([listConversations({ status, site: sp.site }), unreadCount()]);

  return (
    <main className="admin">
      <AutoRefresh unread={unread} />
      <div className="admin-top">
        <h1>문의 {unread > 0 && <span className="badge">안 읽음 {unread}</span>}</h1>
        <div className="tabs">
          {STATUSES.map(([k, label]) => (
            <Link key={k} className={`tab ${status === k ? "on" : ""}`} href={`/admin?s=${k}${sp.site ? `&site=${sp.site}` : ""}`}>{label}</Link>
          ))}
          <form action={logout}><button className="tab" style={{ background: "transparent", cursor: "pointer" }}>로그아웃</button></form>
        </div>
      </div>
      <div className="list">
        {rows.length === 0 && <p className="notice" style={{ padding: 24 }}>대화가 없습니다</p>}
        {rows.map((r) => (
          <Link key={r.id} className="item" href={`/admin/${r.id}`}>
            <span className="who">
              {r.unread && <span className="dot" aria-label="안 읽음" />}
              {r.contact?.name || r.contact?.email || "이름 없음"}
              {r.site && <span className="badge">{r.site}</span>}
              {r.source === "channeltalk" && <span className="badge">채널톡 이관</span>}
            </span>
            <span className="meta">{when(r.last_message_at)}</span>
            <span className="last">{r.last_body ?? ""}</span>
          </Link>
        ))}
      </div>
    </main>
  );
}
