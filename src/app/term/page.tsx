import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { currentUser } from "@/lib/console-auth";
import { pickLocale, t } from "@/lib/i18n";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import SiteFooter from "@/components/SiteFooter";
import "@/styles/q-base.css";
import "../send/send.css";
import "./term.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: { absolute: t("ko", "term.title.brand") } };

// term.quiry.me / : 로그인한 사람은 워크스페이스 입구(/console)로, 아니면 안내와 로그인.
export default async function TermHome() {
  if (await currentUser()) redirect("/console");
  const L = pickLocale((await headers()).get("accept-language"));
  return (
    <div style={{ background: "var(--wh)" }}>
    <div className="sd-console td-console sd-unsub">
      <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
      <main className="sd-un-card">
        <b className="sd-un-brand">quiry term</b>
        <h1>{t(L, "term.home.title")}</h1>
        <p>{t(L, "term.home.body")}</p>
        <a className="sd-btn" href={`/login?next=${encodeURIComponent("/console")}`}>{t(L, "term.home.login")}</a>
      </main>
    </div>
    <SiteFooter L={L} base="https://quiry.me" maxw={440} pad={24} line={false} />
    </div>
  );
}
