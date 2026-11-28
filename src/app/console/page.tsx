import { redirect } from "next/navigation";
import { currentUser } from "@/lib/console-auth";
import { db } from "@/lib/db";
import "@/components/console/console.css";

export const dynamic = "force-dynamic";

// 내가 속한 워크스페이스로 보낸다
export default async function ConsoleHome({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const sp = await searchParams;
  const user = await currentUser();
  if (!user) redirect("/login?next=/console");
  const owned = await db().from("workspaces").select("slug").eq("owner_account_id", user.id);
  const member = await db().from("memberships").select("workspaces(slug)").eq("account_id", user.id).eq("status", "active");
  const slugs = [
    ...(owned.data ?? []).map((w) => w.slug as string),
    ...((member.data ?? []) as unknown as { workspaces: { slug: string } | null }[]).map((m) => m.workspaces?.slug).filter(Boolean) as string[],
  ];
  if (slugs.length === 1 && !sp.denied) redirect(`/console/${slugs[0]}/inbox`);
  // 소유자 지정 전 첫 로그인: proofer 로 가서 console-auth 가 OWNER_EMAIL 을 확인한다
  if (!slugs.length && !sp.denied) redirect("/console/proofer/inbox");
  return (
    <main className="qc-login">
      <div className="qc-login-card">
        <h1>워크스페이스</h1>
        {sp.denied && <p className="qc-err">이 워크스페이스에 접근할 권한이 없습니다. 관리자에게 초대를 요청해 주세요.</p>}
        <ul className="qc-wslist">{[...new Set(slugs)].map((s) => <li key={s}><a href={`/console/${s}/inbox`}>{s}</a></li>)}</ul>
        <form action="/auth/logout" method="post"><button className="qc-btn ghost">로그아웃</button></form>
      </div>
    </main>
  );
}
