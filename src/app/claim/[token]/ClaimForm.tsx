"use client";

import { useEffect, useState } from "react";
import { browserSupabase } from "@/lib/supabase-browser";
import { accountOrigin } from "@/lib/base-url";
import { t as tr, type Locale } from "@/lib/i18n";

type Ws = { slug: string; name: string; sites: number };
type Props = { token: string; origin: string; expiresAt: string; locale: Locale; loggedIn: boolean; workspaces: Ws[]; maxWrong: number; url: string; pk: string; takenAt?: string };

const G = (
  <svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18"><path fill="#4285F4" d="M22.5 12.3c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.5c2.1-1.9 3.3-4.7 3.3-8" /><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.5-2.7c-1 .7-2.3 1.1-3.8 1.1-2.9 0-5.4-2-6.3-4.7H2.1v2.8A11 11 0 0 0 12 23" /><path fill="#FBBC05" d="M5.7 14a6.6 6.6 0 0 1 0-4.2V7H2.1a11 11 0 0 0 0 9.9z" /><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7l3.6 2.8C6.6 7.3 9.1 5.4 12 5.4" /></svg>
);
const slugOf = (origin: string) => { try { return new URL(origin).hostname.split(".")[0].toLowerCase().replace(/[^a-z0-9-]/g, "").replace(/^-+|-+$/g, "").slice(0, 30); } catch { return ""; } };
const KEY = (token: string) => `claim-code:${token}`;

export default function ClaimForm(p: Props) {
  const t = (key: string, vars?: Record<string, string>) => tr(p.locale, key, vars);
  const api = `/api/v1/claimable/${encodeURIComponent(p.token)}`;
  const post = (body: Record<string, unknown>) => fetch(api, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [received, setReceived] = useState<number | null>(null);
  const [verified, setVerified] = useState<string | null>(null); // 맞다고 확인된 코드. 로그인한 뒤에만 다음 화면
  const [dest, setDest] = useState("");
  const [name, setName] = useState("");
  const [slug, setSlug] = useState(slugOf(p.origin));
  const [reported, setReported] = useState(false);

  // 연결됨(ClaimTaken)
  if (p.takenAt) {
    return (
      <main className="card">
        <div className="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg></div>
        <h1>{t("claim.taken.title")}</h1>
        <p className="d">{t("claim.taken.desc", { at: p.takenAt })}</p>
        <div className="f">
          <a className="btn" href="/console">{t("claim.taken.inbox")}</a>
          <button type="button" className="btn line" disabled={reported} onClick={async () => { await post({ action: "report" }); setReported(true); }}>{t("claim.taken.report")}</button>
        </div>
        <p className="note" role="status">{reported ? t("claim.taken.reported") : t("claim.taken.note")}</p>
      </main>
    );
  }

  // 코드 확인: 틀린 횟수는 서버가 센다
  async function verify(c: string): Promise<boolean> {
    setErr(null); setBusy(true);
    try {
      const r = await post({ action: "verify", code: c });
      const j = await r.json();
      if (r.ok) { setReceived(j.received?.conversations ?? 0); return true; }
      if (j.error === "wrong_code") setErr(t("claim.wrong", { n: String(j.attempts_left) }));
      else if (r.status === 423 || r.status === 410 || r.status === 409) { location.reload(); return false; }
      else setErr(t("claim.error"));
    } catch { setErr(t("claim.error")); }
    finally { setBusy(false); }
    return false;
  }
  const clean = code.replace(/\D/g, "");
  const redirectTo = () => `${accountOrigin(location.origin)}/auth/callback?next=${encodeURIComponent(`/claim/${p.token}`)}`;

  async function viaLogin(kind: "google" | "email") {
    if (!(await verify(clean))) return;
    sessionStorage.setItem(KEY(p.token), clean);
    if (kind === "email") { location.href = `/login?next=${encodeURIComponent(`/claim/${p.token}`)}`; return; }
    const { error } = await browserSupabase(p.url, p.pk).auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirectTo() } });
    if (error) setErr(t("claim.error"));
  }
  // 로그인한 채 돌아왔을 때: 로그인 전에 맞다고 확인한 코드가 있으면 다시 확인하고 고르기로 간다
  async function next() {
    if (await verify(clean)) setVerified(clean);
  }
  useEffect(() => {
    const saved = p.loggedIn ? sessionStorage.getItem(KEY(p.token)) : null;
    if (!saved) return;
    sessionStorage.removeItem(KEY(p.token)); setCode(saved);
    void verify(saved).then((ok) => ok && setVerified(saved));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    setErr(null); setBusy(true);
    try {
      const target = dest ? { workspace: dest } : { name: name.trim() || slug, slug };
      const r = await post({ action: "connect", code: verified, target });
      const j = await r.json();
      if (r.ok) { location.href = `/console/${j.workspace}`; return; }
      const known = ["domain_taken", "free_limit", "site_exists", "slug_taken", "forbidden"];
      if (r.status === 409 && j.error === "claimed") { location.reload(); return; }
      setErr(known.includes(j.error) ? t(`claim.pick.err.${j.error}`) : j.error === "bad_name" || j.error === "bad_slug" ? t("claim.pick.err.bad") : t("claim.error"));
    } catch { setErr(t("claim.error")); }
    finally { setBusy(false); }
  }

  // 고르기(ClaimPick): 코드가 맞고 로그인한 뒤에만
  if (p.loggedIn && verified) {
    const host = p.origin.replace(/^https?:\/\//, "");
    return (
      <main className="card">
        <h1>{t("claim.pick.title")}</h1>
        <p className="d">{t("claim.pick.desc", { origin: host, n: String(received ?? 0) })}</p>
        <form onSubmit={connect}>
          <ul className="pick">
            <li>
              <label><input type="radio" name="dest" checked={dest === ""} onChange={() => setDest("")} /><span className="t"><b>{t("claim.pick.new")}</b><span>{t("claim.pick.newSub")}</span></span></label>
              {dest === "" && (
                <div className="sub">
                  <div className="fld"><span className="lbl">{t("claim.pick.name")}</span><input className="input" value={name} placeholder={slug} maxLength={60} onChange={(e) => setName(e.target.value)} /></div>
                  <div className="fld"><span className="lbl">{t("claim.pick.slug")}</span><span className="slug"><span className="pre">quiry.me/</span><input className="input" value={slug} required maxLength={30} onChange={(e) => setSlug(e.target.value.toLowerCase())} /></span></div>
                </div>
              )}
            </li>
            {p.workspaces.map((w) => (
              <li key={w.slug}>
                <label><input type="radio" name="dest" checked={dest === w.slug} onChange={() => setDest(w.slug)} /><span className="t"><b>{t("claim.pick.add", { name: w.name })}</b><span>{t("claim.pick.addSub", { n: String(w.sites) })}</span></span></label>
              </li>
            ))}
          </ul>
          {err && <p className="err" role="alert" style={{ marginTop: 12 }}>{err}</p>}
          <div className="f"><button className="btn" disabled={busy || (dest === "" && !slug)} aria-busy={busy}>{t("claim.pick.go")}</button></div>
        </form>
        <p className="note">{t("claim.pick.note")}</p>
      </main>
    );
  }

  // 코드 입력(ClaimPage): 사이트 주소와 코드 칸만 보인다
  const host = p.origin.replace(/^https?:\/\//, "");
  const date = new Intl.DateTimeFormat(p.locale, { month: "long", day: "numeric", timeZone: "Asia/Seoul" }).format(new Date(p.expiresAt));
  const [pre, post2] = t("claim.by", { origin: "\u0000" }).split("\u0000");
  return (
    <main className="card">
      <p className="exp">{t("claim.exp", { date })}</p>
      <h1>{t("claim.title")}</h1>
      <p className="by">{pre}<b>{host}</b>{post2}</p>
      <div className="f">
        <label className="fld"><span className="lbl">{t("claim.code")}</span>
          <input className="input" inputMode="numeric" autoComplete="one-time-code" placeholder={t("claim.code.ph")} value={code} maxLength={7} style={{ fontSize: 20, letterSpacing: ".08em" }} aria-invalid={err ? true : undefined} onChange={(e) => setCode(e.target.value)} autoFocus />
          <span className="hint">{t("claim.code.hint")}</span>
        </label>
        {err && <p className="err" role="alert">{err}</p>}
      </div>
      <div className="f" style={{ marginTop: 16 }}>
        {p.loggedIn ? (
          <button type="button" className="btn" disabled={busy || clean.length !== 6} onClick={next}>{t("claim.next")}</button>
        ) : (
          <>
            <button type="button" className="btn line" disabled={busy || clean.length !== 6} onClick={() => viaLogin("google")}>{G}{t("claim.google")}</button>
            <button type="button" className="btn line" disabled={busy || clean.length !== 6} onClick={() => viaLogin("email")}>{t("claim.email")}</button>
          </>
        )}
      </div>
      <p className="note">{t("claim.note", { n: String(p.maxWrong) })}</p>
    </main>
  );
}
