"use client";
import { useActionState, useState } from "react";
import { startWorkspace, type StartState } from "./actions";
import { t, type Locale } from "@/lib/i18n";
import PartnerDialog from "@/components/console/PartnerDialog";

// 이름에서 주소 제안: 영문 소문자, 숫자, 하이픈만 남긴다. 한글 이름이면 사이트 호스트의 첫 마디로 대신한다
const suggest = (name: string, url: string) => {
  const f = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30);
  return f(name) || f((url.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").split(/[./:]/)[0]) ?? "");
};

export default function StartForm({ locale, linkUrl }: { locale: Locale; linkUrl?: string }) {
  const [st, act, pending] = useActionState<StartState, FormData>(startWorkspace, {});
  const [name, setName] = useState(st.values?.name ?? "");
  const [url, setUrl] = useState(st.values?.url ?? "");
  const [slug, setSlug] = useState(st.values?.slug ?? "");
  const [touched, setTouched] = useState(false);
  const T = (k: string) => t(locale, k);
  const e = st.error;
  const slugErr = e === "slug" || e === "slugTaken" || e === "slugReserved" ? e : null;
  const generic = e === "rateLimited" || e === "server" ? e : null;
  return (
    <form className="f" action={act}>
      {linkUrl && <input type="hidden" name="link_url" value={linkUrl} />}
      <label className="fld"><span className="lbl">{T("console.start.name")}</span>
        <input className="input" name="name" value={name} autoComplete="organization" required maxLength={60} aria-invalid={e === "name"} aria-describedby={e === "name" ? "st-name-e" : undefined}
          onChange={(ev) => { setName(ev.target.value); if (!touched) setSlug(suggest(ev.target.value, url)); }} />
        {e === "name" && <span className="err" id="st-name-e" role="alert">{T("console.start.err.name")}</span>}
      </label>
      <div className="fld"><label className="lbl" htmlFor="st-slug">{T("console.start.slug")}</label>
        <span className="slug"><span className="pre">quiry.me/console/</span>
          <input className="input" id="st-slug" name="slug" value={slug} spellCheck={false} required maxLength={30} autoCapitalize="none" aria-invalid={!!slugErr} aria-describedby={slugErr ? "st-slug-e" : undefined}
            onChange={(ev) => { setTouched(true); setSlug(ev.target.value.toLowerCase()); }} /></span>
        {slugErr && <span className="err" id="st-slug-e" role="alert">{T(`console.start.err.${slugErr}`)}</span>}
      </div>
      <label className="fld"><span className="lbl">{T("console.start.url")}</span>
        <input className="input" name="url" value={url} inputMode="url" spellCheck={false} required placeholder="https://" aria-invalid={e === "url"} aria-describedby={e === "url" ? "st-url-e" : undefined}
          onChange={(ev) => { setUrl(ev.target.value); if (!touched && !name) setSlug(suggest("", ev.target.value)); }} />
        {e === "url" ? <span className="err" id="st-url-e" role="alert">{T("console.start.err.url")}</span> : <span className="hint">{T("console.start.urlHint")}</span>}
      </label>
      {generic && <p className="err" role="alert">{T(`console.start.err.${generic}`)}</p>}
      <button className="btn" disabled={pending}>{T("console.start.submit")}</button>
      {/* 서버가 free_limit 으로 막으면 일반 오류 대신 Business 안내 팝업(닫으면 워크스페이스 선택 화면) */}
      {e === "freeLimit" && <PartnerDialog locale={locale} kind="workspace" closeHref="/console" login />}
    </form>
  );
}
