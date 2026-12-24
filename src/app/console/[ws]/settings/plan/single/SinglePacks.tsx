"use client";

import { useState } from "react";
import Link from "next/link";
import { quiry } from "@/components/embed/quiry";
import Icon from "@/components/console/Icon";
import PackName, { type PackApp } from "@/components/PackName";
import { t, type Locale } from "@/lib/i18n";
import { BUSINESS_PRICE_WON, exceedsBusiness, type AppPack } from "@/lib/plan-table";

const FEATURES: Record<PackApp, number> = { chat: 2, send: 2, form: 2, term: 2, link: 1 };
const COLOR: Record<PackApp, [string, string]> = { chat: ["#EEF2FF", "#344FE0"], send: ["#FFF1E8", "#C2410C"], form: ["#E8F6F7", "#0E7581"], term: ["#F1F7E6", "#4D7C0F"], link: ["#E6F4FC", "#0A7BC4"] };

// 개별팩 카드 다섯 개. 여러 개를 골라 합이 Business+ 가격을 넘으면 Business+ 안내를 보인다. 가격과 크레딧은 plan-table 에서 받은 packs 에서만 읽는다.
export default function SinglePacks({ locale, ws, packs, on }: { locale: Locale; ws: string; packs: AppPack[]; on: string[] }) {
  const T = (k: string, v?: Record<string, string | number>) => t(locale, k, v);
  const [sel, setSel] = useState<string[]>([]);
  const n = (v: number) => v.toLocaleString(locale === "en" ? "en-US" : "ko-KR");
  const sum = packs.filter((p) => sel.includes(p.code)).reduce((a, p) => a + p.price_won, 0);
  const toggle = (c: string) => setSel((s) => (s.includes(c) ? s.filter((x) => x !== c) : [...s, c]));
  const ask = (code: string) => (quiry()?.open as ((o: { spot: string }) => void) | undefined)?.({ spot: `settings-plan-pack-${code}` });
  return (
    <div className="q-sec first">
      <div className="q-sech"><h2>{T("settings.plan.single.pick")}</h2><Link className="q-link" href={`/console/${ws}/settings/plan/credits?rate=1`}>{T("settings.plan.creditHow")}</Link></div>
      <div className="q-packs">
        {packs.map((p) => {
          const app = p.code as PackApp, used = on.includes(p.code), picked = sel.includes(p.code), [bg, fg] = COLOR[app];
          return (
            <article key={p.code} className={`q-pl${used || picked ? " on" : ""}`} id={`pack-${p.code}`}>
              <div className="q-pl-t"><h3><PackName app={app} /></h3>{used ? <span className="q-chip">{T("settings.plan.using")}</span> : <span className="q-pk-app" style={{ background: bg, color: fg }}>{T(`settings.plan.single.${p.code}.app`)}</span>}</div>
              <div className="q-pl-p"><b className="q-num">{T("settings.plan.won", { n: n(p.price_won) })}</b><span>{T("settings.plan.bizPriceSub")}</span></div>
              <p className="q-pl-for">{T(`settings.plan.single.${p.code}.for`)}</p>
              <ul>
                <li><Icon name="check" /><span>{T("settings.plan.single.credit", { n: n(Math.round(p.monthly_credits / 10000)) })}<small className="q-muted">{T(`settings.plan.single.${p.code}.sub`)}</small></span></li>
                <li><Icon name="check" /><span>{T("settings.plan.single.contacts")}</span></li>
                {Array.from({ length: FEATURES[app] }, (_, i) => <li key={i}><Icon name="check" /><span>{T(`settings.plan.single.${p.code}.f${i + 1}`)}</span></li>)}
              </ul>
              {used ? <button type="button" className="q-btn outline" disabled>{T("settings.plan.current")}</button> : (
                <>
                  <button type="button" className="q-btn outline" aria-pressed={picked} onClick={() => toggle(p.code)}>{T(picked ? "settings.plan.single.picked" : "settings.plan.single.add")}</button>
                  <button type="button" className="q-btn" onClick={() => ask(p.code)}>{T("settings.plan.single.start")}</button>
                </>
              )}
            </article>
          );
        })}
      </div>
      {exceedsBusiness(sum) && (
        <div className="q-bundle" role="status">
          <p>{T("settings.plan.single.bundle", { sum: n(sum), biz: n(BUSINESS_PRICE_WON) })}</p>
          <Link className="q-btn" href={`/console/${ws}/settings/plan`}>{T("settings.plan.single.toBiz")}</Link>
        </div>
      )}
      <p className="q-muted">{T("settings.plan.single.note")}</p>
    </div>
  );
}
