"use client";

import { useEffect, useState } from "react";
import { useTimeout } from "@/hooks/useTimeout";
import { browserSupabase } from "@/lib/supabase-browser";
import { accountOrigin } from "@/lib/base-url";
import { t as tr, type Locale } from "@/lib/i18n";

const COOLDOWN = 60;
// "{terms}" 같은 자리를 링크로 바꾼다(새 탭)
function linkify(s: string, links: Record<string, [string, string]>) {
  return s.split(/(\{\w+\})/).map((x, i) => { const l = links[x.slice(1, -1)]; return l ? <a key={i} href={l[0]} target="_blank" rel="noopener">{l[1]}</a> : x; });
}
const G = (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" /><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" /><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" /><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" /></svg>
);

export default function LoginForm({ pending, url, pk, next, locale, failed, legal }: { pending?: string; url: string; pk: string; next: string; locale: Locale; failed: boolean | "google"; legal: "all" | "terms" | null }) {
  const t = (key: string, vars?: Record<string, string>) => tr(locale, key, vars);
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [err, setErr] = useState<string | null>(failed ? t(failed === "google" ? "console.login.googleFailed" : "console.login.failed") : null);
  const [wait, setWait] = useState(0);
  const redirectTo = () => `${accountOrigin(location.origin)}/auth/callback?next=${encodeURIComponent(next)}`;

  useTimeout(() => setWait(wait - 1), wait > 0 ? 1000 : null, [wait]);

  // 다시 보내기 중에도 보낸 뒤 화면을 유지한다(resending)
  const [resending, setResending] = useState(false);
  async function sendLink(e?: React.FormEvent) {
    e?.preventDefault();
    const again = state === "sent";
    again ? setResending(true) : setState("sending");
    setErr(null);
    const { error } = await browserSupabase(url, pk).auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirectTo(), shouldCreateUser: true } });
    setResending(false);
    if (error) {
      const m = error.message.toLowerCase();
      setErr(m.includes("banned") ? t("console.login.withdrawn") : m.includes("rate") ? t("console.login.rateLimited") : m.includes("invalid") ? t("login.badEmail") : t("console.login.sendFailed"));
      setState(again ? "sent" : "idle");
      return;
    }
    document.cookie = `q_login_email=${encodeURIComponent(email.trim())};path=/;max-age=3600;samesite=lax`; // 만료 화면이 이메일을 미리 채운다
    setState("sent"); setWait(COOLDOWN);
  }

  async function google() {
    setErr(null);
    const { error } = await browserSupabase(url, pk).auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirectTo() } });
    if (error) setErr(t("console.login.googleFailed"));
  }

  if (state === "sent") {
    const [pre, post] = t("login.sent.desc", { email: "\u0000" }).split("\u0000");
    return (
      <>
        <main className="card" aria-live="polite">
          <span className="ok"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg></span>
          <h1>{t("login.sent.title")}</h1>
          <p className="d">{pre}<span className="mailto">{email.trim()}</span>{post}</p>
          <div className="tips">{t("login.sent.tips")}</div>
          <div className="or">{t("login.sent.notCame")}</div>
          <button type="button" className="btn line" disabled={wait > 0 || resending} onClick={() => sendLink()}>
            {wait > 0 ? t("login.sent.wait", { n: String(wait) }) : t("login.sent.resend")}
          </button>
          {err && <p className="err" role="alert" style={{ marginTop: 12 }}>{err}</p>}
        </main>
        <p className="foot"><button type="button" className="lk" onClick={() => { setState("idle"); setErr(null); setWait(0); }}>{t("login.sent.other")}</button></p>
      </>
    );
  }
  return (
    <>
      <main className="card">
        <h1>{t(pending ? "login.link.title" : "login.title")}</h1>
        <p className="d">{t(pending ? "login.link.desc" : "login.desc")}</p>
        {pending && (
          <div className="pend"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></svg><b>{pending}</b><span>{t("login.link.chip")}</span></div>
        )}
        <form className="f" onSubmit={sendLink}>
          <label className="lbl" htmlFor="login-email">{t("console.common.email")}</label>
          <input id="login-email" className="input" type="email" name="email" required placeholder="name@company.com" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus aria-invalid={err ? true : undefined} aria-describedby={err ? "login-err" : undefined} />
          {err && <p id="login-err" className="err" role="alert">{err}</p>}
          <button className="btn" disabled={state === "sending" || !email.trim()} aria-busy={state === "sending"}>{state === "sending" ? t("common.sending") : t("login.send")}</button>
        </form>
        <div className="or">{t("console.login.or")}</div>
        <button type="button" className="btn line" onClick={google}>{G}{t("login.google")}</button>
        {legal && <p className="terms">{linkify(t(legal === "all" ? "login.legal" : "login.legalTerms"), { terms: ["/terms", t("legal.doc.terms")], dpa: ["/terms/dpa", t("legal.doc.dpa")], privacy: ["/privacy", t("legal.doc.privacy")] })}</p>}
      </main>
      <p className="foot">{t("login.first")} <a href="/#contact">{t("login.attach")}</a></p>
    </>
  );
}
