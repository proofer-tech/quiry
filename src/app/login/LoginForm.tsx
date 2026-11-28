"use client";

import { useState } from "react";
import { browserSupabase } from "@/lib/supabase-browser";
import { t as tr, type Locale } from "@/lib/i18n";

export default function LoginForm({ url, pk, next, locale }: { url: string; pk: string; next: string; locale: Locale }) {
  const t = (key: string, vars?: Record<string, string>) => tr(locale, key, vars);
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [err, setErr] = useState<string | null>(null);
  const sb = browserSupabase(url, pk);
  const redirectTo = () => `${location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  async function sendLink(e: React.FormEvent) {
    e.preventDefault();
    setState("sending"); setErr(null);
    const { error } = await sb.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirectTo(), shouldCreateUser: true } });
    if (error) { setErr(error.message.includes("rate") ? t("console.login.rateLimited") : t("console.login.sendFailed")); setState("idle"); return; }
    setState("sent");
  }

  async function google() {
    setErr(null);
    const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirectTo() } });
    if (error) setErr(t("console.login.googleFailed"));
  }

  if (state === "sent") return <p className="q-flash" role="status">{t("console.login.linkSent", { email })}</p>;
  return (
    <div className="stack">
      <form onSubmit={sendLink}>
        <label className="sr-only" htmlFor="login-email">{t("console.common.email")}</label>
        <input id="login-email" className="q-input" type="email" required placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus aria-invalid={err ? true : undefined} />
        <button className="q-btn lg" disabled={state === "sending" || !email.trim()} aria-busy={state === "sending"}>{state === "sending" ? t("common.sending") : t("console.login.sendLink")}</button>
      </form>
      <div className="q-or">{t("console.login.or")}</div>
      <button className="q-btn outline lg" onClick={google}>{t("console.login.google")}</button>
      {err && <p className="q-err" role="alert">{err}</p>}
    </div>
  );
}
