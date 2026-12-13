"use client";
import { useRef } from "react";
import { t, type Locale } from "@/lib/i18n";
import Icon from "@/components/console/Icon";

// 검색, 상태, 정렬: GET 폼이다. 고르면 바로 보내고, 검색은 Enter 로 보낸다. 쪽은 처음으로 돌아간다.
export default function FormTools({ q, status, sort, per, kind, sorts, children, locale }: { locale: Locale; q: string; status: string; sort: string; per: number; kind: "list" | "archive"; sorts: [string, string][]; children?: React.ReactNode }) {
  const f = useRef<HTMLFormElement>(null);
  const go = () => f.current?.requestSubmit();
  const label = t(locale, kind === "list" ? "form.fl.tools.forms" : "form.fl.tools.archived");
  return (
    <form ref={f} method="get" className="qf-tools">
      <label className="qf-srch"><Icon name="search" /><span className="sr-only">{t(locale, "form.fl.tools.searchAria", { label })}</span><input name="q" defaultValue={q} placeholder={t(locale, "form.fl.tools.placeholder", { label })} /></label>
      {kind === "list" && (
        <select className="qf-input" name="status" defaultValue={status} aria-label={t(locale, "form.fl.tools.status")} onChange={go} style={{ width: 140 }}>
          <option value="">{t(locale, "form.fl.tools.allStatus")}</option><option value="open">{t(locale, "form.fl.status.open")}</option><option value="closed">{t(locale, "form.fl.status.closed")}</option><option value="locked">{t(locale, "form.fl.status.locked")}</option>
        </select>
      )}
      <span className="qf-end" />
      {children}
      <select className="qf-input" name="sort" defaultValue={sort} aria-label={t(locale, "form.fl.tools.sort")} onChange={go} style={{ width: 150 }}>
        {sorts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <input type="hidden" name="per" value={per} />
    </form>
  );
}
