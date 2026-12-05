"use client";
import { useRef, useState } from "react";
import { t, type Locale } from "@/lib/i18n";
import LinkEditor from "./LinkEditor";
import { copyText, toast } from "./ToastHost";
import LkIcon from "./LkIcon";

// 목록 화면의 브라우저 조각: 새 링크 버튼(창), 짧은 주소 복사, 검색·필터(GET 폼)

export function NewLinkButton({ locale: L, ws, partner, suggestions }: { locale: Locale; ws: string; partner: boolean; suggestions: Record<string, string[]> }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="lk-btn" onClick={() => setOpen(true)}><LkIcon name="plus" />{t(L, "link.console.list.new")}</button>
      {open && <LinkEditor locale={L} ws={ws} partner={partner} suggestions={suggestions} onClose={() => setOpen(false)} />}
    </>
  );
}

export function CopyShort({ locale: L, short }: { locale: Locale; short: string }) {
  return (
    <button type="button" className="lk-ib" aria-label={t(L, "link.console.list.copy")} title={t(L, "link.console.list.copy")}
      onClick={async () => toast(t(L, (await copyText(short)) ? "link.console.toast.copied" : "link.console.toast.copyFail"))}><LkIcon name="copy" /></button>
  );
}

// 검색은 Enter 로, 고르기는 바로 보낸다. 쪽은 처음으로 돌아간다
export function ListTools({ locale: L, q, from, period, sort }: { locale: Locale; q: string; from: string; period: string; sort: string }) {
  const f = useRef<HTMLFormElement>(null);
  const go = () => f.current?.requestSubmit();
  const sel = (name: string, value: string, label: string, opts: string[]) => (
    <span className="lk-sel">
      <select className="lk-input sm" name={name} defaultValue={value} aria-label={t(L, `link.console.list.${label}`)} onChange={go}>
        {opts.map((o) => <option key={o} value={o}>{t(L, `link.console.list.${label}.${o}`)}</option>)}
      </select>
    </span>
  );
  return (
    <form ref={f} method="get" className="lk-tools">
      <label className="lk-srch"><LkIcon name="search" /><span className="sr-only">{t(L, "link.console.list.search")}</span>
        <input name="q" defaultValue={q} placeholder={t(L, "link.console.list.searchPh")} /></label>
      {sel("from", from, "from", ["all", "manual", "form"])}
      <span className="lk-end" />
      {sel("period", period, "period", ["30", "7", "90", "all"])}
      {sel("sort", sort, "sort", ["recent", "clicks", "contacts"])}
    </form>
  );
}
