"use client";

import { useState } from "react";
import { browserSupabase } from "@/lib/supabase-browser";

export default function LoginForm({ url, pk, next }: { url: string; pk: string; next: string }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [err, setErr] = useState<string | null>(null);
  const sb = browserSupabase(url, pk);
  const redirectTo = () => `${location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  async function sendLink(e: React.FormEvent) {
    e.preventDefault();
    setState("sending"); setErr(null);
    const { error } = await sb.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirectTo(), shouldCreateUser: true } });
    if (error) { setErr(error.message.includes("rate") ? "잠시 후 다시 시도해 주세요." : "메일을 보내지 못했어요. 다시 시도해 주세요."); setState("idle"); return; }
    setState("sent");
  }

  async function google() {
    setErr(null);
    const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirectTo() } });
    if (error) setErr("구글로 로그인하지 못했어요. 메일로 로그인 링크를 받아 주세요.");
  }

  if (state === "sent") return <p className="q-flash" role="status">로그인 링크를 보냈어요. {email} 메일함에서 링크를 눌러 주세요.</p>;
  return (
    <div className="stack">
      <form onSubmit={sendLink}>
        <label className="sr-only" htmlFor="login-email">이메일</label>
        <input id="login-email" className="q-input" type="email" required placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus aria-invalid={err ? true : undefined} />
        <button className="q-btn lg" disabled={state === "sending" || !email.trim()} aria-busy={state === "sending"}>{state === "sending" ? "보내는 중" : "메일로 로그인 링크 받기"}</button>
      </form>
      <div className="q-or">또는</div>
      <button className="q-btn outline lg" onClick={google}>구글 계정으로 로그인</button>
      {err && <p className="q-err" role="alert">{err}</p>}
    </div>
  );
}
