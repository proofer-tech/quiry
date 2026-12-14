"use client";
import { Fragment, useEffect, useRef, useState } from "react";
import { takeQlk } from "@/lib/qlk-client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { t, type Locale } from "@/lib/i18n";

export type PubQuestion = { key: string; kind: string; label: string; required: boolean; placeholder: string | null; help_text: string | null; hidden: boolean; options: unknown; max_length: number | null; display: string; max_choices: number | null; allow_other: boolean; consent?: { text: string; night: boolean; nightText: string } | null };
export type PubForm = { id: string; title: string; done: string; gate: boolean; once: boolean; draft: boolean; questions: PubQuestion[]; closeAfter?: number | null };
type Answers = Record<string, string | string[]>;

// 함정 칸 이름(서버 form-submit.ts 의 TRAP_FIELD 와 같다. 서버 전용 모듈이라 값만 맞춘다)
const TRAP = "website";

// 방문자 설문 화면(FormPage)과 제출 뒤 화면(FormDone), 닫힘 안내.
// embed: 바깥 틀(머리줄) 없이 그리고, 제출이 끝나면 부모 창에 postMessage 로 알린다. 받는 쪽은 부모 창의 origin 으로만 보낸다.
// 주어 표지: 한국어는 끝 글자 받침에 따라 이/가를 붙인다
const subj = (n: string, locale: string) => {
  if (!locale.startsWith("ko")) return n;
  const c = n.charCodeAt(n.length - 1) - 0xac00;
  return n + (c >= 0 && c < 11172 && c % 28 ? "이" : "가");
};

export default function FormPage({ embed, layer, locale, closed, form, brand, site, supabase }: {
  embed: boolean; layer?: boolean; locale: Locale; closed: "closed" | "missing" | null; form: PubForm | null; brand: boolean;
  site?: { name: string; icon?: string | null; ws: string; widget: string; url?: string | null }; supabase?: { url: string; key: string };
}) {
  const tt = (k: string, v?: Record<string, string | number>) => t(locale, k, v);
  const [vals, setVals] = useState<Answers>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<Answers | null>(null);
  const trap = useRef<HTMLInputElement>(null);
  const sbRef = useRef<SupabaseClient | null>(null); // 제출할 때 한 번만 만든다
  const hid = useRef<Answers>({}); // 숨긴 질문 값(사이트가 values 로 넘긴다). 화면에 없고 제출에만 실린다
  const root = useRef<HTMLDivElement>(null);
  // quiry link 클릭: 사이트 팝업은 설치 코드가 넘긴 k, 단독 주소는 도착 주소의 qlk 를 이 기기에 기억한 값
  const qlk = useRef("");
  useEffect(() => { qlk.current = takeQlk(new URLSearchParams(location.search).get("k")); }, []);
  const [closedNow, setClosedNow] = useState(false); // 쓰는 도중 설문이 닫힌 경우
  const keep = `quiry-form-vals:${form?.id}`; // 닫힌 뒤에도 쓴 답을 그 기기에만 남긴다(서버로 보내지 않는다)

  // Quiry.form.open 의 values 는 주소 해시(#v=JSON)로 온다. 해시는 서버로 가지 않는다. 보이는 질문은 미리 채우고 나머지는 숨긴 값으로 쥔다
  useEffect(() => {
    if (!form) return;
    let v: Record<string, unknown> = {};
    try { v = JSON.parse(decodeURIComponent(new URLSearchParams(location.hash.slice(1)).get("v") ?? "{}")) ?? {}; } catch { return; }
    const seen = new Set(form.questions.map((q) => q.key)), pre: Answers = {};
    for (const [k, x] of Object.entries(v)) {
      const val = Array.isArray(x) ? x.map(String) : typeof x === "string" || typeof x === "number" ? String(x) : null;
      if (val === null) continue;
      if (seen.has(k)) pre[k] = val; else hid.current[k] = val;
    }
    let saved: Answers = {};
    try { saved = JSON.parse(localStorage.getItem(keep) ?? "{}") ?? {}; } catch { /* 깨진 값은 버린다 */ }
    setVals((p) => ({ ...pre, ...saved, ...p }));
  }, [form]); // eslint-disable-line react-hooks/exhaustive-deps

  // 모달 높이를 부모(로더)에 알린다. 부모 origin 은 제출 알림과 같은 방식으로 정한다
  // 시작 페이지: 로더가 site 쿼리로 넘긴 사이트 주소(해시 없음)만 쓴다. 단독 주소와 QR 은 비운다. iframe 자신의 주소는 보내지 않는다
  const siteUrl = () => { const u = new URLSearchParams(location.search).get("site") ?? ""; return /^https?:\/\//i.test(u) ? u.split("#")[0].slice(0, 500) : null; };
  const parentOrigin = () => { try { if (document.referrer) return new URL(document.referrer).origin; } catch { /* 같은 origin */ } return location.origin; };
  useEffect(() => {
    if (!embed || layer || window.parent === window || !root.current) return;
    const el = root.current, send = () => window.parent.postMessage({ quiry: true, type: "form-height", h: Math.ceil(el.getBoundingClientRect().height) }, parentOrigin());
    const ro = new ResizeObserver(send); ro.observe(el); send();
    return () => ro.disconnect();
  }, [embed, layer, done]);
  // 모달(embed, layer 아님)이고 닫는 초가 있으면 완료 화면에서 1초마다 줄인다. 실제로 닫는 일은 로더가 한다
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!done || !embed || layer || !form?.closeAfter) return;
    setLeft(form.closeAfter);
    const t = setInterval(() => setLeft((n) => (n && n > 1 ? n - 1 : n)), 1000);
    return () => clearInterval(t);
  }, [done, embed, layer, form?.closeAfter]);
  const closeBtn = embed && layer ? <button type="button" className="x" aria-label={tt("form.page.close")} onClick={() => window.parent.postMessage({ quiry: true, type: "form-close" }, parentOrigin())}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg></button> : null;
  // 사이트 팝업(embed)의 닫힘 화면은 로더에 알리고, 로더가 문의 위젯이 있다고 답하면(form-ctx) 문의 버튼을 보인다
  const [ctxOn, setCtxOn] = useState(false);
  const shut = closed === "closed" || closedNow;
  useEffect(() => {
    if (!embed || window.parent === window || !shut) return;
    const on = (e: MessageEvent) => { if (e.source === window.parent && e.data?.quiry === true && e.data.type === "form-ctx") setCtxOn(!!e.data.widget); };
    window.addEventListener("message", on);
    window.parent.postMessage({ quiry: true, type: "form-closed" }, parentOrigin());
    return () => window.removeEventListener("message", on);
  }, [embed, shut]);
  // 인증 단계: load(확인 중) verify(코드 입력) form(쓰기) once(이미 응답함). 인증이 필요 없는 설문은 바로 form
  const [stage, setStage] = useState<"load" | "verify" | "form" | "once">(form?.gate ? "load" : "form");
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [digits, setDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [prior, setPrior] = useState<{ at: string; answers: Answers } | null>(null);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const otp = useRef<(HTMLInputElement | null)[]>([]);
  const ready = useRef(false); // 임시저장을 불러온 뒤에만 자동 저장한다
  const [other, setOtherMap] = useState<Record<string, boolean>>({}); // 기타를 골라 입력 칸이 열린 질문

  async function call(op: string, body: Record<string, unknown>) {
    const sb = (sbRef.current ??= createClient(supabase!.url, supabase!.key, { auth: { storageKey: `quiry-${site!.ws}` } }));
    let { data } = await sb.auth.getSession();
    if (!data.session) {
      const r = await sb.auth.signInAnonymously();
      if (r.error) throw r.error;
      data = { session: r.data.session! };
    }
    return fetch(`/api/widget/${op}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${data.session!.access_token}`, "x-quiry-workspace": site!.ws, "x-quiry-widget": site!.widget, "accept-language": locale },
      body: JSON.stringify({ form_id: form?.id, locale, ...body }),
    });
  }
  // 인증 상태를 읽어 단계를 정한다. 임시저장이 켜져 있으면 쓰던 답도 불러온다
  async function enter() {
    try {
      const st = (await (await call("form-state", {})).json()) as { verified?: boolean; email?: string | null; responded?: { at: string; answers: Answers } | null };
      if (!st.verified) { setStage("verify"); return; }
      if (st.email) setEmail(st.email);
      if (st.responded) { setPrior(st.responded); setStage("once"); return; }
      if (form!.draft) {
        const d = (await (await call("form-draft", {})).json()) as { values?: Answers | null };
        if (d.values) { setVals(d.values); setSavedAt(new Date()); }
      }
      ready.current = true;
      setStage("form");
    } catch { setStage("verify"); setErr(tt("form.page.errorGeneric")); }
  }
  useEffect(() => { if (form?.gate && supabase && site) void enter(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  // 쓰다가 멈추면 1.2초 뒤에 임시저장
  useEffect(() => {
    if (stage !== "form" || !form?.draft || !ready.current || !Object.keys(vals).length) return;
    const h = setTimeout(async () => {
      try { if ((await call("form-draft-save", { values: vals })).ok) setSavedAt(new Date()); } catch { /* 다음 입력 때 다시 */ }
    }, 1200);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vals, stage]);

  const Brand = brand ? (
    <div className="brand"><a href="https://quiry.me/?utm_source=form&utm_medium=badge" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2.5" /><path d="M8 8h8M8 12h8M8 16h4" /></svg>
      <span><b>quiry</b>{tt("form.page.brand").replace(/^quiry/, "")}</span></a></div>
  ) : null;
  const head = (!embed || layer) && site ? <header className="ph"><span className="fav" aria-hidden="true">{site.icon ? <img src={site.icon} alt="" /> : site.name.slice(0, 1)}</span><b>{site.name}</b>{closeBtn}</header> : null;

  if (closed === "closed" || closedNow) {
    const host = (() => { try { return site?.url ? new URL(site.url).host : null; } catch { return null; } })();
    return <div className="pg" ref={root}>{head}<main className="pb"><div className="pc vf cl" role="status" aria-labelledby="ct">
      <div className="closed"><span className="ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="3" width="16" height="18" rx="2.5" /><path d="M8 8h8M8 12h5" /><circle cx="17" cy="17" r="5" fill="var(--q-surface-soft)" /><path d="M15.5 15.5v3M18.5 15.5v3" /></svg></span>
        {form?.title ? <span className="nm">{form.title}</span> : null}
        <h2 id="ct">{tt("form.closed.title")}</h2><p className="m">{(site?.name ? tt("form.closed.bodyNamed", { who: subj(site.name, locale), name: site.name }) : tt("form.closed.body")).split("\n").map((l, i) => <Fragment key={i}>{i ? <br /> : null}{l}</Fragment>)}</p></div>
      {site && embed ? (ctxOn ? <button type="button" className="send" onClick={() => window.parent.postMessage({ quiry: true, type: "form-contact" }, parentOrigin())}>{tt("form.closed.contact", { name: site.name })}</button> : null)
        : site ? <a className="send" href={`/w/${site.ws}/${site.widget}`}>{tt("form.closed.contact", { name: site.name })}</a> : null}
      {host && !embed ? <a className="ghost" href={site!.url!} rel="noopener">{tt("form.closed.site", { host })}</a> : null}
      {Brand}
    </div></main></div>;
  }
  if (closed || !form) {
    const miss = closed === "missing";
    return <div className="pg" ref={root}>{head}<main className="pb"><div className="pc vf" role="status">
      <div className="lead"><h2>{tt(miss ? "form.closed.missing" : "form.closed.title")}</h2><p>{tt(miss ? "form.closed.missingBody" : "form.closed.body")}</p></div>{Brand}
    </div></main></div>;
  }

  if (done) {
    const mail = form.questions.find((q) => q.kind === "email");
    const email = mail && typeof done[mail.key] === "string" ? (done[mail.key] as string) : "";
    return <div className="pg" ref={root}>{head}<main className="pb"><div className="pc vf donev" role="status">
      <span className="ok" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg></span>
      <h2>{form.done}</h2>
      <p className="m">{tt("form.done.reply")}{email ? <><br />{tt("form.done.replyTo", { email })}</> : null}</p>
      {left ? <span className="close" role="status">{tt("form.done.closing", { n: left })}</span> : null}
      {Brand}
    </div></main></div>;
  }

  if (stage === "load") return <div className="pg">{head}<main className="pb"><div className="pc vf" role="status"><p className="m">{tt("form.verify.loading")}</p></div></main></div>;

  async function sendCode() {
    if (busy) return;
    setBusy(true); setErr(null);
    try {
      const r = await call("verify-start", { kind: "email", value: email.trim() });
      if (!r.ok) { setErr(tt(r.status === 400 ? "form.verify.errEmail" : r.status === 429 ? "form.verify.errMany" : "form.page.errorGeneric")); return; }
      setSent(true); setDigits(["", "", "", "", "", ""]); setTimeout(() => otp.current[0]?.focus(), 0);
    } catch { setErr(tt("form.page.errorGeneric")); } finally { setBusy(false); }
  }
  async function confirmCode() {
    if (busy) return;
    setBusy(true); setErr(null);
    try {
      const r = await call("verify", { kind: "email", value: email.trim(), code: digits.join("") });
      if (!r.ok) {
        const m = ((await r.json().catch(() => ({}))) as { error?: string }).error ?? "";
        setErr(tt(m === "code_mismatch" ? "form.verify.errCode" : m === "code_expired" ? "form.verify.errExpired" : m === "too_many_attempts" ? "form.verify.errAttempts" : "form.page.errorGeneric"));
        return;
      }
      await enter();
    } catch { setErr(tt("form.page.errorGeneric")); } finally { setBusy(false); }
  }
  const typeDigit = (i: number, v: string) => {
    const d = v.replace(/\D/g, "");
    if (!d) { setDigits((p) => p.map((x, k) => (k === i ? "" : x))); return; }
    setDigits((p) => { const n = [...p]; [...d].slice(0, 6 - i).forEach((c, k) => { n[i + k] = c; }); return n; });
    otp.current[Math.min(i + d.length, 5)]?.focus();
  };

  if (stage === "verify") {
    const full = digits.every(Boolean);
    return <div className="pg">{head}<main className="pb"><form className="pc vf" onSubmit={(e) => { e.preventDefault(); void (sent ? confirmCode() : sendCode()); }}>
      <div className="lead"><h2>{form.title}</h2></div>
      <div className="fl">
        <label className="f"><span className="lb">{tt("form.verify.email")}<span className="req" aria-label={tt("form.page.required")}>*</span></span>
          <input className="in" type="email" required value={email} onChange={(e) => { setEmail(e.target.value); setSent(false); }} autoComplete="email" />
          <span className="help">{tt("form.verify.help")}{form.once ? ` ${tt("form.verify.helpOnce")}` : ""}</span></label>
        {sent ? <fieldset className="f vcode"><legend className="lb">{tt("form.verify.code")}</legend>
          <div className="otp">{digits.map((d, i) => <input key={i} ref={(el) => { otp.current[i] = el; }} value={d} inputMode="numeric" autoComplete={i === 0 ? "one-time-code" : "off"} maxLength={6}
            aria-label={tt("form.verify.digit", { n: i + 1 })} onChange={(e) => typeDigit(i, e.target.value)}
            onKeyDown={(e) => { if (e.key === "Backspace" && !d && i > 0) otp.current[i - 1]?.focus(); }} />)}</div>
          <div className="foot2"><span>{tt("form.verify.attempts")}</span><button type="button" onClick={() => void sendCode()} disabled={busy}>{tt("form.verify.resend")}</button></div>
        </fieldset> : null}
      </div>
      {err ? <p className="err" role="alert">{err}</p> : null}
      <button type="submit" className="send" disabled={busy || (sent ? !full : !email.trim())}>{sent ? tt("form.verify.confirm") : tt("form.verify.getCode")}</button>
      {Brand}
    </form></main></div>;
  }

  if (stage === "once" && prior) {
    const when = new Date(prior.at).toLocaleString(locale, { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
    const rows = form.questions.filter((q) => prior.answers[q.key] !== undefined).slice(0, 3);
    return <div className="pg">{head}<main className="pb"><div className="pc vf" role="status">
      <div className="donev2"><span className="ok" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg></span>
        <h2>{tt("form.once.title")}</h2><p className="m">{tt("form.once.body", { email, when })}<br />{tt("form.once.once")}</p></div>
      {rows.length ? <dl className="sum">{rows.map((q) => <Fragment key={q.key}><dt>{q.label}</dt><dd>{[prior.answers[q.key]].flat().join(", ")}</dd></Fragment>)}</dl> : null}
      {site ? <a className="send" href={`/w/${site.ws}/${site.widget}`}>{tt("form.once.app")}</a> : null}
      {Brand}
    </div></main></div>;
  }

  const setOtherOn = (k: string, on: boolean) => setOtherMap((p) => ({ ...p, [k]: on }));
  const set = (k: string, v: string | string[]) => setVals((p) => ({ ...p, [k]: v }));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !supabase || !site) return;
    setBusy(true); setErr(null);
    try {
      const res = await call("form-submit", { values: { ...hid.current, ...vals }, [TRAP]: trap.current?.value ?? "", page_url: embed ? siteUrl() : null, qlk: qlk.current || undefined });
      if (!res.ok) {
        const m = ((await res.json().catch(() => ({}))) as { error?: string }).error ?? "";
        if (m.startsWith("form_closed")) { try { localStorage.setItem(keep, JSON.stringify({ ...vals })); } catch { /* 저장 공간이 없으면 그대로 */ } setClosedNow(true); return; }
        if (m === "already_responded" || m === "verify_required") { await enter(); return; }
        setErr(tt(m.startsWith("invalid_answer") ? "form.page.errorInvalid" : res.status === 429 ? "form.page.errorFast" : "form.page.errorGeneric"));
        return;
      }
      try { localStorage.removeItem(keep); } catch { /* 없어도 된다 */ }
      setDone(vals);
      if (embed && window.parent !== window) {
        // 부모 창을 연 주소(Referer)의 origin 으로만 보낸다. 모르면 같은 origin 으로 보내 값이 새지 않게 한다
        let target = location.origin;
        try { if (document.referrer) target = new URL(document.referrer).origin; } catch { /* 형식이 틀리면 같은 origin */ }
        window.parent.postMessage({ quiry: true, type: "form-submitted", formId: form!.id, values: { ...hid.current, ...vals }, closeAfter: form!.closeAfter ?? null }, target);
      }
    } catch { setErr(tt("form.page.errorGeneric")); } finally { setBusy(false); }
  }

  return <div className="pg" ref={root}>{head}<main className="pb">
    <form id="vf-form" className="pc vf" onSubmit={submit}>
      <div className="lead"><h2>{form.title}</h2></div>
      {form.gate && email ? <div className="who"><span className="ok"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>{email}</span>
        <a href="#" onClick={(e) => { e.preventDefault(); ready.current = false; setSent(false); setStage("verify"); }}>{tt("form.verify.change")}</a></div> : null}
      <div className="fl">
        {form.questions.map((q) => {
          const opts = Array.isArray(q.options) ? q.options.map(String) : [];
          const label = <span className="lb">{q.label}{q.required ? <span className="req" aria-label={tt("form.page.required")}>*</span> : null}</span>;
          const help = q.help_text ? <span className="help">{q.help_text}</span> : null;
          if (q.kind === "consent" && q.consent) { // 약관과 동의: 늘 선택이고 꺼진 채로 보인다. 야간 체크는 설정이 켜진 질문에만 있고 광고 동의가 켜져야 고를 수 있다
            const cur = Array.isArray(vals[q.key]) ? (vals[q.key] as string[]) : [];
            const tog = (tok: string) => set(q.key, tok === "ok" ? (cur.includes("ok") ? [] : ["ok", ...cur.filter((x) => x === "night")]) : cur.includes("night") ? cur.filter((x) => x !== "night") : [...cur, "night"]);
            return <fieldset key={q.key} className="f">
              <label className={cur.includes("ok") ? "opt on" : "opt"}><input type="checkbox" name={q.key} className="sr" checked={cur.includes("ok")} onChange={() => tog("ok")} /><i aria-hidden="true" />{tt("form.page.consentOpt")} {q.label}</label>
              {q.consent.text ? <span className="help" style={{ whiteSpace: "pre-wrap" }}>{q.consent.text}</span> : null}
              {q.consent.night ? <><label className={cur.includes("night") ? "opt on" : "opt"}><input type="checkbox" className="sr" checked={cur.includes("night")} disabled={!cur.includes("ok")} onChange={() => tog("night")} /><i aria-hidden="true" />{tt("form.page.consentOpt")} {tt("form.page.consentNight")}</label>
                {q.consent.nightText ? <span className="help" style={{ whiteSpace: "pre-wrap" }}>{q.consent.nightText}</span> : null}</> : null}
              {help}
            </fieldset>;
          }
          if (q.kind === "single_choice" || q.kind === "multi_choice") {
            const multi = q.kind === "multi_choice";
            const cur = vals[q.key];
            const on = (o: string) => (Array.isArray(cur) ? cur.includes(o) : cur === o);
            // 기타: 보기에 없는 값이 기타 답이다. 고르는 순간 빈 칸으로 열고, 입력 칸에서 적는다
            const curList = Array.isArray(cur) ? cur : cur ? [cur] : [];
            const otherVal = curList.find((x) => !opts.includes(x));
            const otherOn = otherVal !== undefined || other[q.key] === true;
            const full = multi && !!q.max_choices && curList.length >= q.max_choices;
            const setOther = (v: string) => set(q.key, multi ? [...curList.filter((x) => opts.includes(x)), ...(v ? [v] : [])] : v);
            if (!multi && q.display === "select") {
              return <label key={q.key} className="f">{label}
                <select className="in" name={q.key} required={q.required} value={otherOn ? "\u0001other" : (cur as string) ?? ""}
                  onChange={(e) => { const v = e.target.value; setOtherOn(q.key, v === "\u0001other"); set(q.key, v === "\u0001other" ? "" : v); }}>
                  <option value="">{tt("form.page.pick")}</option>
                  {opts.map((o) => <option key={o} value={o}>{o}</option>)}
                  {q.allow_other ? <option value={"\u0001other"}>{tt("form.page.other")}</option> : null}
                </select>
                {otherOn ? <input className="in" name={`${q.key}_other`} maxLength={200} placeholder={tt("form.page.otherHint")} value={otherVal ?? ""} onChange={(e) => setOther(e.target.value)} /> : null}
                {help}</label>;
            }
            return <fieldset key={q.key} className="f">
              <legend>{label}</legend>
              <div className="opts">{opts.map((o) => <label key={o} className={on(o) ? "opt on" : "opt"}>
                <input type={multi ? "checkbox" : "radio"} name={q.key} checked={on(o)} className="sr" disabled={full && !on(o)}
                  onChange={() => { if (!multi) setOtherOn(q.key, false); set(q.key, multi ? (on(o) ? (cur as string[]).filter((x) => x !== o) : [...curList, o]) : o); }} />
                <i aria-hidden="true" />{o}</label>)}
                {q.allow_other ? <label className={otherOn ? "opt on" : "opt"}>
                  <input type={multi ? "checkbox" : "radio"} name={q.key} checked={otherOn} className="sr" disabled={full && !otherOn}
                    onChange={() => { if (multi && otherOn) { setOtherOn(q.key, false); setOther(""); } else { setOtherOn(q.key, true); if (!multi) set(q.key, ""); } }} />
                  <i aria-hidden="true" />{tt("form.page.other")}</label> : null}</div>
              {otherOn ? <input className="in" name={`${q.key}_other`} maxLength={200} placeholder={tt("form.page.otherHint")} value={otherVal ?? ""} onChange={(e) => setOther(e.target.value)} /> : null}
              {help}
            </fieldset>;
          }
          const common = { name: q.key, maxLength: q.kind === "short_text" ? q.max_length ?? 100 : q.kind === "long_text" ? q.max_length ?? 2000 : undefined, placeholder: q.placeholder ?? "", required: q.required, value: (vals[q.key] as string) ?? "", onChange: (e: React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>) => set(q.key, e.target.value) };
          return <label key={q.key} className="f">{label}
            {q.kind === "long_text" ? <textarea className="in" {...common} /> : <input className="in" type={q.kind === "email" ? "email" : q.kind === "phone" ? "tel" : "text"} {...common} />}
            {help}</label>;
        })}
      </div>
      <input ref={trap} name={TRAP} className="trap" tabIndex={-1} autoComplete="off" aria-hidden="true" defaultValue="" />
      {err ? <p className="err" role="alert">{err}</p> : null}
      {form.draft ? null : <><button type="submit" className="send" disabled={busy}>{busy ? tt("form.page.sending") : tt("form.page.send")}</button>{Brand}</>}
    </form>
  </main>
  {form.draft ? <div className="bar vf"><span className="st">{savedAt ? <><b>{tt("form.draft.saved")}</b> · {savedAt.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })}</> : null}</span>
    <button type="submit" form="vf-form" className="send" disabled={busy}>{busy ? tt("form.page.sending") : tt("form.page.send")}</button></div> : null}
  </div>;
}
