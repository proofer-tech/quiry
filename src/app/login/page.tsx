import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { safeNext } from "@/lib/safe-next";
import { linkPrefill } from "@/lib/link-utm";
import { TrackOnMount } from "@/components/track";
import { isLocale, t } from "@/lib/i18n";
import { cookies } from "next/headers";
import { hostTitle } from "@/lib/host-brand";
import { anonLocale } from "@/lib/locale";
import { currentUser } from "@/lib/console-auth";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import { privacyOn, termsOn } from "@/lib/legal-data-public";
import LoginForm from "./LoginForm";
import "./login.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const h = await headers();
  const c = (await cookies()).get("q_locale")?.value;
  const locale = isLocale(c) ? c : anonLocale(h.get("accept-language"));
  return { title: hostTitle(t(locale, "login.title"), h.get("host"), locale) };
}

// 로그인: 연한 배경 가운데 카드(시안 Login, LoginSent)
export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; error?: string; e?: string }> }) {
  const sp = await searchParams;
  const locale = anonLocale((await headers()).get("accept-language"));
  const next = safeNext(sp.next);
  if (await currentUser()) redirect(next);
  // link 랜딩에서 줄일 주소를 넣고 온 경우: next 에 실린 link_url 을 칩으로 보인다(없거나 http, https 가 아니면 보통 로그인)
  const pending = linkPrefill(new URL(next, "https://x.invalid").searchParams.get("link_url"));
  return (
    <div className="ln" lang={locale}>
      <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
      <a href="/" aria-label={t(locale, "landing.nav.home")}><img className="wm" src="/brand/quiry-wordmark.svg" alt="quiry" /></a>
      {pending && <TrackOnMount name="link_onboard" step="login_view" />}
      <LoginForm pending={pending?.replace(/^https?:\/\//, "").replace(/\/$/, "")} url={process.env.SUPABASE_URL!} pk={process.env.SUPABASE_PUBLISHABLE_KEY!} next={next} locale={locale} failed={sp.e === "google" ? "google" : !!sp.error} legal={(await termsOn()) ? ((await privacyOn()) ? "all" : "terms") : null} />
    </div>
  );
}
