"use client";
import { t, type Locale } from "@/lib/i18n";
import { useRouter, usePathname, useSearchParams } from "next/navigation";

export default function PerPage({ per, options, locale }: { per: number; options: number[]; locale: Locale }) {
  const r = useRouter(), path = usePathname(), sp = useSearchParams();
  return (
    <label className="qf-per"><span className="sr-only">{t(locale, "form.fl.perPage")}</span>
      <select className="qf-input" value={per} style={{ width: 110 }} onChange={(e) => { const n = new URLSearchParams(sp); n.set("per", e.target.value); n.delete("page"); r.replace(`${path}?${n}`); }}>
        {options.map((o) => <option key={o} value={o}>{t(locale, "form.fl.perOption", { n: o })}</option>)}
      </select>
    </label>
  );
}
