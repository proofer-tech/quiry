import { redirect } from "next/navigation";
import { checkPassword, isAdmin, startSession } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

async function login(form: FormData) {
  "use server";
  const pw = String(form.get("password") ?? "");
  await new Promise((r) => setTimeout(r, 400));
  if (!checkPassword(pw)) redirect("/admin/login?e=1");
  await startSession();
  redirect("/admin");
}

export default async function Login({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  if (await isAdmin()) redirect("/admin");
  const { e } = await searchParams;
  return (
    <main className="admin" style={{ maxWidth: 360, paddingTop: 80 }}>
      <h1 style={{ marginBottom: 16 }}>quiry 관리</h1>
      <form action={login} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <input className="field" type="password" name="password" placeholder="비밀번호" autoFocus required />
        <button className="btn" type="submit">들어가기</button>
        {e && <p className="err">비밀번호가 맞지 않습니다</p>}
      </form>
    </main>
  );
}
