"use client";
import { useEffect, useState } from "react";
import { DEFAULT_THEME, themeCss } from "@/lib/theme";
import { isLocale, pickLocale, t, type Locale } from "@/lib/i18n";
import { browserSupabase } from "@/lib/supabase-browser";
import { accountOrigin, errorHome } from "@/lib/base-url";
import ErrorScene from "./ErrorScene";
import "./error.css";

/** 로그인 링크 만료 화면의 다시 받기 폼. 로그인 화면과 같은 경로(signInWithOtp)로 보낸다 */
function Resend({ L, url, pk, next, email: e0 }: { L: Locale; url: string; pk: string; next: string; email: string }) {
  const [email, setEmail] = useState(e0);
  const [st, setSt] = useState<"idle" | "sending" | "sent">("idle");
  const [err, setErr] = useState("");
  async function send(e: React.FormEvent) {
    e.preventDefault();
    setSt("sending"); setErr("");
    const { error } = await browserSupabase(url, pk).auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: `${accountOrigin(location.origin)}/auth/callback?next=${encodeURIComponent(next)}`, shouldCreateUser: true } });
    if (!error) return setSt("sent");
    const m = error.message.toLowerCase();
    setErr(t(L, m.includes("rate") ? "console.login.rateLimited" : m.includes("invalid") ? "login.badEmail" : "console.login.sendFailed"));
    setSt("idle");
  }
  return (
    <form className="er-form" onSubmit={send}>
      <label htmlFor="er-em">{t(L, "console.common.email")}</label>
      <input id="er-em" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={err ? true : undefined} />
      <button className="btn" disabled={st === "sending" || !email.trim()} aria-busy={st === "sending"}>{st === "sending" ? t(L, "common.sending") : t(L, "error.expired.send")}</button>
      <p className="msg" role={err ? "alert" : "status"} aria-live="polite">{err || (st === "sent" ? t(L, "error.expired.sent") : "")}</p>
    </form>
  );
}

/** 오류 화면 한 장(시안 ErrorNotFound, ErrorServer, ErrorForbidden, ErrorLinkExpired). 상태 코드, 서버, 원인은 쓰지 않는다.
 *  locale 은 서버가 알면 넘기고(not-found), 모르면 q_locale 쿠키와 브라우저 언어에서 마운트 뒤에 고른다(error, global-error) */
export default function ErrorScreen({ kind, locale, reset, who, email, next, sb }: {
  kind: "notFound" | "server" | "forbidden" | "linkExpired"; locale?: Locale; reset?: () => void;
  /** forbidden: 가린 로그인 이메일 */ who?: string; /** linkExpired: 미리 채울 이메일, 로그인 뒤 갈 곳, 브라우저 Supabase 키 */ email?: string; next?: string; sb?: { url: string; pk: string } }) {
  const [L, setL] = useState<Locale>(locale ?? "ko");
  useEffect(() => {
    if (locale) return;
    const c = document.cookie.match(/(?:^|; )q_locale=(\w+)/)?.[1];
    setL(isLocale(c) ? c : pickLocale(navigator.language));
  }, [locale]);
  // quiry.me 가 아닌 호스트(chat, form, link, send, lead)에서는 링크를 quiry.me 절대 주소로. 호스트 앞머리를 떼서 만들어 로컬과 미리 보기에서도 맞다. quiry.me 는 상대 주소 그대로
  const [home, setHome] = useState(""), [chat, setChat] = useState(false);
  useEffect(() => {
    const h = errorHome(location.protocol, location.host);
    if (h) { setHome(h.origin); setChat(h.chat); }
  }, []);
  useEffect(() => {
    const tell = () => window.dispatchEvent(new Event("quiry:errorpage"));
    tell();
    return () => { tell(); };
  }, []);
  const nf = kind === "notFound";
  const scene = { notFound: "cut", server: "tangle", forbidden: "lock", linkExpired: "clock" } as const;
  return (
    <div className="er" lang={L}>
      <style dangerouslySetInnerHTML={{ __html: themeCss(DEFAULT_THEME, ":root") }} />
      <header className="er-top"><a href={`${home}/`} aria-label={t(L, "landing.nav.home")}><img src="/brand/quiry-wordmark.svg" alt="quiry" /></a>{who && <span className="who"><span className="num">{who}</span><form action="/auth/logout" method="post"><button className="so">{t(L, "console.shell.logout")}</button></form></span>}</header>
      <main className="er-main"><div className="er-box">
        <ErrorScene scene={scene[kind]} />
        <h1>{t(L, `error.${kind === "linkExpired" ? "expired" : kind}.title`)}</h1>
        <p>{t(L, `error.${kind === "linkExpired" ? "expired" : kind}.body`)}</p>
        {kind === "linkExpired" && sb ? <>
          <Resend L={L} url={sb.url} pk={sb.pk} next={next ?? "/console"} email={email ?? ""} />
          <p className="er-sub">{t(L, "error.expired.invite")}</p>
        </> : <div className="er-acts">
          {kind === "forbidden" ? <>
            <a className="btn" href={chat ? (next ?? "/console") : `${home}${next ?? "/console"}`}>{t(L, "error.openInbox")}</a>
          </> : nf ? <>
            <a className="btn" href={`${home}/`}>{t(L, "error.home")}</a>
            <a className="btn line" href={`${home}/console`}>{t(L, "error.openConsole")}</a>
          </> : <>
            <button type="button" className="btn" onClick={() => (reset ? reset() : location.reload())}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" /></svg>
              {t(L, "error.retry")}
            </button>
            <a className="btn line" href={`${home}/`}>{t(L, "error.home")}</a>
          </>}
        </div>}
      </div></main>
      <footer className="er-foot">
        {/* ponytail: 클라이언트 컴포넌트라 시행 여부를 못 읽어 두 링크를 항상 보인다. 약관이 다시 초안이 되면 서버에서 prop 으로 내린다 */}
        <a href={`${home}/terms`}>{t(L, "legal.doc.terms")}</a>
        <a href={`${home}/privacy`}>{t(L, "legal.doc.privacy")}</a>
        <span>{t(L, "error.copyright")}</span>
      </footer>
    </div>
  );
}
