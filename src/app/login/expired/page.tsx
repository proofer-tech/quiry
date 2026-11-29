import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { isLocale } from "@/lib/i18n";
import { anonLocale } from "@/lib/locale";
import { currentUser } from "@/lib/console-auth";
import ErrorScreen from "@/components/error/ErrorScreen";

export const dynamic = "force-dynamic";

// 만료됐거나 이미 쓴 로그인 링크(시안 ErrorLinkExpired). 로그인 화면이 남긴 q_login_email 쿠키로 이메일을 미리 채운다
export default async function Expired({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const sp = await searchParams;
  const next = sp.next && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/console";
  if (await currentUser()) redirect(next);
  const store = await cookies();
  const c = store.get("q_locale")?.value;
  const locale = isLocale(c) ? c : anonLocale((await headers()).get("accept-language"));
  const email = decodeURIComponent(store.get("q_login_email")?.value ?? "");
  return <ErrorScreen kind="linkExpired" locale={locale} email={email} next={next} sb={{ url: process.env.SUPABASE_URL!, pk: process.env.SUPABASE_PUBLISHABLE_KEY! }} />;
}
