"use client";
import { useRef, useState } from "react";

const SUB = "\u0001";
// 이메일 입력 -> 6자리 코드 입력 -> 로그인. 서버는 /api/c/login-code, login-verify (f4c2e04d)
export default function SignInForm({ s, L, deco, legal }: { s: Record<string, string>; L: string; deco: React.ReactNode; legal: React.ReactNode }) {
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [digits, setDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const code = digits.join("");

  const post = async (op: string, body: object) => {
    const r = await fetch(`/api/c/${op}`, { method: "POST", headers: { "Content-Type": "application/json", "Accept-Language": L }, body: JSON.stringify(body) });
    if (r.ok) return;
    const e = ((await r.json().catch(() => ({}))) as { error?: string }).error ?? "";
    throw new Error(s[`err.${e}`] ?? s["err.generic"]);
  };
  const run = async (fn: () => Promise<void>) => { if (busy) return; setBusy(true); setMsg(null); try { await fn(); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); } };

  const sendCode = (resend: boolean) => run(async () => {
    await post("login-code", { email });
    setDigits(["", "", "", "", "", ""]);
    setStep("code");
    if (resend) setMsg(s.resent);
    setTimeout(() => refs.current[0]?.focus(), 0);
  });
  const verify = (c: string) => run(async () => { await post("login-verify", { email, code: c, devices: [] }); location.replace("/c/"); });

  const setAt = (i: number, v: string) => {
    const d = v.replace(/\D/g, "");
    if (!d) { setDigits((x) => x.map((y, k) => (k === i ? "" : y))); return; }
    const next = [...digits];
    [...d].slice(0, 6 - i).forEach((c, k) => { next[i + k] = c; });
    setDigits(next);
    refs.current[Math.min(i + d.length, 5)]?.focus();
    if (next.every(Boolean)) verify(next.join(""));
  };

  if (step === "email") {
    return (
      <>
        <header className="cs-top"><img src="/c/quiry-logo.svg" alt="quiry" /></header>
        {deco}
        <main className="cs-main">
          <h1 className="cs-h">{s.headA}<br /><span className="hl">{s.headB}</span></h1>
          <form className="cs-form" onSubmit={(e) => { e.preventDefault(); sendCode(false); }}>
            <label className="cs-field">
              <span>{s.email}</span>
              <input type="email" inputMode="email" autoComplete="email" placeholder={s.emailPh} required value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            {msg && <p className="cs-err" role="alert">{msg}</p>}
            <button className="cs-btn" disabled={busy}>{s.send}</button>
          </form>
        </main>
        <footer className="cs-foot">{legal}</footer>
      </>
    );
  }
  const [a, b] = s.sentTo.replace("{email}", SUB).split(SUB);
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (code.length === 6) verify(code); }} style={{ display: "contents" }}>
      <div className="cs-bar">
        <button type="button" className="cs-icon" aria-label={s.back} onClick={() => { setStep("email"); setMsg(null); }}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
        </button>
      </div>
      <main className="cs-main v">
        <div className="cs-lead">
          <h1 className="cs-h sm">{s.verifyA}<br />{s.verifyB}</h1>
          <p>{a}<b>{email}</b>{b}</p>
        </div>
        <fieldset className="cs-fs">
          <legend className="sr">{s.codeLabel}</legend>
          <div className="cs-otp">
            {digits.map((d, i) => (
              <input key={i} ref={(el) => { refs.current[i] = el; }} inputMode="numeric" autoComplete={i === 0 ? "one-time-code" : "off"} maxLength={6} value={d}
                aria-label={s.digit.replace("{n}", String(i + 1))} onPaste={(e) => { e.preventDefault(); setAt(i, e.clipboardData.getData("text")); }} onChange={(e) => setAt(i, e.target.value)}
                onKeyDown={(e) => { if (e.key === "Backspace" && !d && i > 0) refs.current[i - 1]?.focus(); }} />
            ))}
          </div>
          <div className="cs-row">
            <span>{s.valid}</span>
            <button type="button" className="cs-link" disabled={busy} onClick={() => sendCode(true)}>{s.resend}</button>
          </div>
          {msg && <p className="cs-err" role="alert">{msg}</p>}
        </fieldset>
      </main>
      <div className="cs-foot v">
        <button className="cs-btn" disabled={busy || code.length < 6}>{s.login}</button>
        <p>{s.spam} <button type="button" className="cs-link" onClick={() => { setStep("email"); setMsg(null); }}>{s.retype}</button></p>
      </div>
    </form>
  );
}
