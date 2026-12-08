import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import "../c.css";
import { appCtx } from "../data";
import AppNav from "../AppNav";
import NewFab from "../NewFab";
import MeSwitches, { LogoutButton } from "./MeSwitches";
import { buildInbox } from "@/lib/customer-core";
import { loadAccount } from "@/lib/customer-inbox";
import { hasPush, myEmails, myPrefs } from "@/lib/customer";
import { t } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: t((await appCtx()).L, "app.me.title") };
}

export const dynamic = "force-dynamic";

const I = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
const mask = (e: string) => { const [u, d] = e.split("@"); return `${u.slice(0, 2)}${"*".repeat(Math.max(u.length - 2, 1))}@${d}`; };

// 내 정보(MobileMe). 로그아웃 상태로 들어오면 /c 가 로그인 화면을 보여 준다
export default async function CMe() {
  const { s, L } = await appCtx();
  if (!s) redirect("/c");
  const [emails, prefs, push, { convs, sites }] = await Promise.all([myEmails(s), myPrefs(s), hasPush(s), loadAccount(s)]);
  const unread = buildInbox(convs, sites, { view: "unread" }).length > 0;
  const go = <svg className="go" {...I}><path d="m9 18 6-6-6-6" /></svg>;
  return (
    <div className="qw">
      <div className="qw-head"><h1 className="qw-title">{t(L, "app.me.title")}</h1></div>
      <main className="qw-main qw-me">
        <section className="qw-sec" aria-labelledby="me-mail">
          <h2 id="me-mail">{t(L, "app.me.email")}</h2>
          <div className="qw-card">
            {emails.map((e) => (
              <div className="qw-item" key={e.email}>
                <span className="ic"><svg {...I}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg></span>
                <span className="v"><span className="num">{mask(e.email)}</span><span className="qw-ok"><i aria-hidden="true" />{t(L, "app.me.verified")}</span></span>
              </div>
            ))}
            <Link className="qw-item qw-add" href="/c/verify">
              <span className="ic"><svg {...I}><path d="M12 5v14M5 12h14" /></svg></span>
              <span className="v"><span>{t(L, "app.me.addEmail")}</span></span>
            </Link>
          </div>
        </section>
        <MeSwitches vapid={process.env.VAPID_PUBLIC_KEY ?? ""} push={push} emailNotify={prefs.email_notify}
          tx={{ title: t(L, "app.me.notify"), app: t(L, "app.me.pushApp"), email: t(L, "app.me.pushEmail"), denied: t(L, "app.me.pushDenied"), unsupported: t(L, "app.me.pushUnsupported"), fail: t(L, "app.me.pushFail") }} />
        <section className="qw-sec" aria-labelledby="me-about">
          <h2 id="me-about">quiry</h2>
          <div className="qw-card">
            <a className="qw-item" href="https://quiry.me/?utm_source=pwa&utm_medium=me" target="_blank" rel="noopener">
              <span className="v"><span>quiry.me</span></span>
              <svg className="go" {...I}><path d="M7 17 17 7M8 7h9v9" /></svg>
            </a>
            <Link className="qw-item" href="/terms"><span className="v"><span>{t(L, "app.me.terms")}</span></span>{go}</Link>
            <Link className="qw-item" href="/privacy"><span className="v"><span>{t(L, "app.me.privacy")}</span></span>{go}</Link>
          </div>
        </section>
        <div className="qw-cbrand">
          <img src="/c/quiry-logo.svg" alt="quiry" />
          <LogoutButton label={t(L, "app.me.logout")} />
        </div>
      </main>
      <AppNav L={L} cur="me" unread={unread} />
      <NewFab s={s} L={L} />
    </div>
  );
}
