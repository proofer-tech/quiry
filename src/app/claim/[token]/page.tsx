import type { Metadata } from "next";
import { headers } from "next/headers";
import { db, must } from "@/lib/db";
import { t } from "@/lib/i18n";
import { anonLocale } from "@/lib/locale";
import { brandedMeta } from "@/lib/host-brand";
import { currentUser } from "@/lib/console-auth";
import { claimPeek } from "@/lib/claimable";
import { CLAIMABLE } from "@/lib/claimable-config";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import ClaimForm from "./ClaimForm";
import "@/app/login/login.css";
import "../claim.css";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const h = await headers();
  return { ...brandedMeta(null, h.get("host"), anonLocale(h.get("accept-language"))), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

const ICON = {
  lock: <><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
};

// 연결 링크: 코드 입력(ClaimPage) -> 고르기(ClaimPick). 연결됨(ClaimTaken), 기한 지남(ClaimExpired)은 상태에 따라 뜬다
export default async function ClaimPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const h = await headers();
  const locale = anonLocale(h.get("accept-language"));
  const r = await claimPeek(token);
  const b = r.body as { state?: string; origin?: string; expires_at?: string; claimed_at?: string };
  const state = r.status === 200 ? b.state : "invalid";
  const shell = (children: React.ReactNode) => (
    <div className="ln" lang={locale}>
      <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
      <a href="/" aria-label={t(locale, "landing.nav.home")}><img className="wm" src="/brand/quiry-wordmark.svg" alt="quiry" /></a>
      {children}
    </div>
  );
  if (state === "open") {
    const user = await currentUser();
    let workspaces: { slug: string; name: string; sites: number }[] = [];
    if (user) {
      const mem = await db().from("memberships").select("workspace_id").eq("account_id", user.id).eq("status", "active");
      const ids = (mem.data ?? []).map((m) => m.workspace_id as string);
      const q = db().from("workspaces").select("slug,name,widgets(count)").is("deleted_at", null).order("name");
      const rows = must(await (ids.length ? q.or(`owner_account_id.eq.${user.id},id.in.(${ids.join(",")})`) : q.eq("owner_account_id", user.id))) as unknown as { slug: string; name: string; widgets: { count: number }[] }[];
      workspaces = rows.filter((w) => !w.slug.startsWith("tmp-")).map((w) => ({ slug: w.slug, name: w.name, sites: w.widgets?.[0]?.count ?? 0 }));
    }
    return shell(<ClaimForm token={token} origin={b.origin!} expiresAt={b.expires_at!} locale={locale} loggedIn={!!user} workspaces={workspaces} maxWrong={CLAIMABLE.maxWrongCodes} url={process.env.SUPABASE_URL!} pk={process.env.SUPABASE_PUBLISHABLE_KEY!} />);
  }
  if (state === "claimed") {
    const at = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Seoul" }).format(new Date(b.claimed_at!));
    return shell(<ClaimForm token={token} origin="" expiresAt="" locale={locale} loggedIn={false} workspaces={[]} maxWrong={CLAIMABLE.maxWrongCodes} url="" pk="" takenAt={at} />);
  }
  const k = state === "expired" ? "expired" : state === "locked" ? "locked" : "invalid";
  return shell(
    <main className="card">
      <div className="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{k === "locked" ? ICON.lock : ICON.clock}</svg></div>
      <h1>{t(locale, `claim.${k}.title`)}</h1>
      <p className="d">{t(locale, `claim.${k}.desc`, { n: String(k === "locked" ? CLAIMABLE.maxWrongCodes : CLAIMABLE.expiresDays) })}</p>
      {k === "expired" && <div className="f"><a className="btn" href="/login">{t(locale, "claim.expired.start")}</a></div>}
      {k !== "invalid" && <p className="note">{t(locale, `claim.${k}.note`)}</p>}
    </main>,
  );
}
