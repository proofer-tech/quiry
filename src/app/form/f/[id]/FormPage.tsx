"use client";
import { useEffect, useRef, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { t, type Locale } from "@/lib/i18n";

export type PubQuestion = { key: string; kind: string; label: string; required: boolean; placeholder: string | null; help_text: string | null; hidden: boolean; options: unknown };
export type PubForm = { id: string; title: string; done: string; questions: PubQuestion[]; closeAfter?: number | null };
type Answers = Record<string, string | string[]>;

// 함정 칸 이름(서버 form-submit.ts 의 TRAP_FIELD 와 같다. 서버 전용 모듈이라 값만 맞춘다)
const TRAP = "website";

// 방문자 설문 화면(FormPage)과 제출 뒤 화면(FormDone), 닫힘 안내.
// embed: 바깥 틀(머리줄) 없이 그리고, 제출이 끝나면 부모 창에 postMessage 로 알린다. 받는 쪽은 부모 창의 origin 으로만 보낸다.
export default function FormPage({ embed, layer, locale, closed, form, brand, site, supabase }: {
  embed: boolean; layer?: boolean; locale: Locale; closed: "closed" | "missing" | null; form: PubForm | null; brand: boolean;
  site?: { name: string; ws: string; widget: string }; supabase?: { url: string; key: string };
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

  // Quiry.openForm 의 values 는 주소 해시(#v=JSON)로 온다. 해시는 서버로 가지 않는다. 보이는 질문은 미리 채우고 나머지는 숨긴 값으로 쥔다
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
    setVals((p) => ({ ...pre, ...p }));
  }, [form]);

  // 모달 높이를 부모(로더)에 알린다. 부모 origin 은 제출 알림과 같은 방식으로 정한다
  const parentOrigin = () => { try { if (document.referrer) return new URL(document.referrer).origin; } catch { /* 같은 origin */ } return location.origin; };
  useEffect(() => {
    if (!embed || layer || window.parent === window || !root.current) return;
    const el = root.current, send = () => window.parent.postMessage({ quiry: true, type: "form-height", h: Math.ceil(el.getBoundingClientRect().height) }, parentOrigin());
    const ro = new ResizeObserver(send); ro.observe(el); send();
    return () => ro.disconnect();
  }, [embed, layer, done]);
  const closeBtn = embed && layer ? <button type="button" className="x" aria-label={tt("form.page.close")} onClick={() => window.parent.postMessage({ quiry: true, type: "form-close" }, parentOrigin())}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg></button> : null;

  const Brand = brand ? (
    <div className="brand"><a href="https://quiry.me"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2.5" /><path d="M8 8h8M8 12h8M8 16h4" /></svg>
      <span><b>quiry</b>{tt("form.page.brand").replace(/^quiry/, "")}</span></a></div>
  ) : null;
  const head = (!embed || layer) && site ? <header className="ph"><span className="fav" aria-hidden="true">{site.name.slice(0, 1)}</span><b>{site.name}</b>{closeBtn}</header> : null;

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
      {Brand}
    </div></main></div>;
  }

  const set = (k: string, v: string | string[]) => setVals((p) => ({ ...p, [k]: v }));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !supabase || !site) return;
    setBusy(true); setErr(null);
    try {
      const sb = (sbRef.current ??= createClient(supabase.url, supabase.key, { auth: { storageKey: `quiry-${site.ws}` } }));
      let { data } = await sb.auth.getSession();
      if (!data.session) {
        const r = await sb.auth.signInAnonymously();
        if (r.error) throw r.error;
        data = { session: r.data.session! };
      }
      const res = await fetch("/api/widget/form-submit", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${data.session!.access_token}`, "x-quiry-workspace": site.ws, "x-quiry-widget": site.widget },
        body: JSON.stringify({ form_id: form!.id, values: { ...hid.current, ...vals }, [TRAP]: trap.current?.value ?? "", page_url: location.href, locale }),
      });
      if (!res.ok) {
        const m = ((await res.json().catch(() => ({}))) as { error?: string }).error ?? "";
        if (m.startsWith("form_closed")) { location.reload(); return; }
        setErr(tt(m.startsWith("invalid_answer") ? "form.page.errorInvalid" : res.status === 429 ? "form.page.errorFast" : "form.page.errorGeneric"));
        return;
      }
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
    <form className="pc vf" onSubmit={submit}>
      <div className="lead"><h2>{form.title}</h2></div>
      <div className="fl">
        {form.questions.map((q) => {
          const opts = Array.isArray(q.options) ? q.options.map(String) : [];
          const label = <span className="lb">{q.label}{q.required ? <span className="req" aria-label={tt("form.page.required")}>*</span> : null}</span>;
          const help = q.help_text ? <span className="help">{q.help_text}</span> : null;
          if (q.kind === "single_choice" || q.kind === "multi_choice") {
            const multi = q.kind === "multi_choice";
            const cur = vals[q.key];
            const on = (o: string) => (Array.isArray(cur) ? cur.includes(o) : cur === o);
            return <fieldset key={q.key} className="f">
              <legend>{label}</legend>
              <div className="opts">{opts.map((o) => <label key={o} className={on(o) ? "opt on" : "opt"}>
                <input type={multi ? "checkbox" : "radio"} name={q.key} checked={on(o)} className="sr"
                  onChange={() => set(q.key, multi ? (on(o) ? (cur as string[]).filter((x) => x !== o) : [...(Array.isArray(cur) ? cur : []), o]) : o)} />
                <i aria-hidden="true" />{o}</label>)}</div>
              {help}
            </fieldset>;
          }
          const common = { name: q.key, placeholder: q.placeholder ?? "", required: q.required, value: (vals[q.key] as string) ?? "", onChange: (e: React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>) => set(q.key, e.target.value) };
          return <label key={q.key} className="f">{label}
            {q.kind === "long_text" ? <textarea className="in" {...common} /> : <input className="in" type={q.kind === "email" ? "email" : q.kind === "phone" ? "tel" : "text"} {...common} />}
            {help}</label>;
        })}
      </div>
      <input ref={trap} name={TRAP} className="trap" tabIndex={-1} autoComplete="off" aria-hidden="true" defaultValue="" />
      {err ? <p className="err" role="alert">{err}</p> : null}
      <button type="submit" className="send" disabled={busy}>{busy ? tt("form.page.sending") : tt("form.page.send")}</button>
      {Brand}
    </form>
  </main></div>;
}
