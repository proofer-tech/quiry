import { redirect } from "next/navigation";
import { currentUser } from "@/lib/console-auth";
import LoginForm from "./LoginForm";
import "@/components/console/console.css";

export const dynamic = "force-dynamic";

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const next = sp.next && sp.next.startsWith("/") ? sp.next : "/console";
  if (await currentUser()) redirect(next);
  return (
    <main className="qc-login">
      <div className="qc-login-card">
        <h1>quiry 콘솔</h1>
        <p className="qc-sub">팀 계정으로 로그인하세요.</p>
        <LoginForm url={process.env.SUPABASE_URL!} pk={process.env.SUPABASE_PUBLISHABLE_KEY!} next={next} />
        {sp.error && <p className="qc-err">로그인하지 못했습니다. 링크가 만료됐다면 다시 받아 주세요.</p>}
      </div>
    </main>
  );
}
