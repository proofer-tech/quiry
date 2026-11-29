"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

// 이메일 입력 -> 6자리 코드. 코드 칸은 입력과 붙여넣기, 지우기로 옮겨 다닌다
export default function VerifyForm({ tx }: { tx: Record<string, string> }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [digits, setDigits] = useState<string[]>(Array(6).fill(""));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const code = digits.join("");

  async function post(op: string, body: object) {
    const r = await fetch(`/api/c/${op}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (r.ok) return true;
    const e = ((await r.json().catch(() => ({}))) as { error?: string }).error ?? "";
    setErr(tx[`err.${e}`] ?? tx["err.other"]);
    return false;
  }
  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    if (busy) return;
    setBusy(true); setErr("");
    if (await post("email-code", { email })) { setSent(true); setDigits(Array(6).fill("")); setTimeout(() => refs.current[0]?.focus(), 0); }
    setBusy(false);
  }
  async function confirm() {
    if (busy || code.length < 6) return;
    setBusy(true); setErr("");
    if (await post("email-verify", { email, code, devices: [] })) { router.replace("/c/me"); router.refresh(); return; }
    setBusy(false);
  }
  function put(i: number, v: string) {
    const d = v.replace(/\D/g, "");
    if (!d) return setDigits((p) => p.map((x, j) => (j === i ? "" : x)));
    setDigits((p) => { const n = [...p]; [...d.slice(0, 6 - i)].forEach((c, k) => { n[i + k] = c; }); return n; });
    refs.current[Math.min(i + d.length, 5)]?.focus();
  }

  return (
    <div className="qw white">
      <header className="qw-bar">
        <Link className="qw-iconbtn" href="/c/me" aria-label={tx.back}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg></Link>
        <strong>{tx.bar}</strong>
      </header>
      {!sent ? (
        <form className="qw-form" onSubmit={send} style={{ flex: 1 }}>
          <div className="lead"><h1 className="qw-title">{tx.emailTitle}</h1><p>{tx.emailLead}</p></div>
          <label className="qw-field">
            <span className="sr">{tx.emailLabel}</span>
            <input type="email" inputMode="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
            {err && <p className="qw-err" role="alert">{err}</p>}
          </label>
          <button type="submit" className="qw-btn block" disabled={busy || !email}>{tx.send}</button>
        </form>
      ) : (
        <>
          <div className="qw-form">
            <div className="lead"><h1 className="qw-title">{tx.title}</h1><p><b>{email}</b>{tx.sent}</p></div>
            <fieldset style={{ margin: 0, padding: 0, border: 0, display: "flex", flexDirection: "column", gap: 8 }}>
              <legend className="sr">{tx.code}</legend>
              <div className="qw-otp">
                {digits.map((d, i) => (
                  <input key={i} ref={(el) => { refs.current[i] = el; }} inputMode="numeric" autoComplete={i === 0 ? "one-time-code" : "off"} maxLength={6} value={d}
                    aria-label={tx.digit.replace("{n}", String(i + 1))} onPaste={(e) => { e.preventDefault(); put(i, e.clipboardData.getData("text")); }} onChange={(e) => put(i, e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Backspace" && !d && i > 0) refs.current[i - 1]?.focus(); if (e.key === "Enter") confirm(); }} />
                ))}
              </div>
              {err && <p className="qw-err" role="alert">{err}</p>}
              <div className="qw-otp-foot"><span>{tx.attempts}</span><button type="button" className="qw-link" onClick={() => send()} disabled={busy}>{tx.resend}</button></div>
            </fieldset>
          </div>
          <div className="qw-foot">
            <button type="button" className="qw-btn block" disabled={busy || code.length < 6} onClick={confirm}>{tx.confirm}</button>
            <p>{tx.spam} <button type="button" className="qw-link" onClick={() => { setSent(false); setErr(""); }}>{tx.retype}</button></p>
          </div>
        </>
      )}
    </div>
  );
}
