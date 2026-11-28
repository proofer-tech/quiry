import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { t } from "@/lib/i18n";
import { anonLocale } from "@/lib/locale";
import { currentUser } from "@/lib/console-auth";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import LoginForm from "./LoginForm";
import "@/styles/q-base.css";
import "@/components/console/console.css";

export const dynamic = "force-dynamic";

// 로그인: 카드나 그림자 없이 왼쪽 정렬 폼 하나
export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const locale = anonLocale((await headers()).get("accept-language"));
  const next = sp.next && sp.next.startsWith("/") ? sp.next : "/console";
  if (await currentUser()) redirect(next);
  return (
    <main className="qc-login">
      <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
      <div className="q-login">
        <img className="q-login-brand" src="/brand/quiry-wordmark.svg" alt="quiry" width={112} height={40} style={{ width: 112, height: "auto" }} />
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <h1>{t(locale, "console.login.title")}</h1>
        </div>
        {sp.error && <p className="q-flash err" role="alert">{t(locale, "console.login.failed")}</p>}
        <LoginForm url={process.env.SUPABASE_URL!} pk={process.env.SUPABASE_PUBLISHABLE_KEY!} next={next} locale={locale} />
      </div>
    </main>
  );
}
