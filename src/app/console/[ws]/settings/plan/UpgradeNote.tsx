"use client";

import { t, type Locale } from "@/lib/i18n";
import { quiry } from "@/components/embed/quiry";
import type { BizPay } from "./PlanCards";

export const BIZ_OPEN = "q-biz-open";

// Free 사용량 아래 Business+ 안내. 시작 단추는 PlanCards 의 Business+ 시작과 같은 팝업을 연다(이벤트로 알린다).
// full: 한도가 찬 항목. 하나도 없으면 일반 제목이다. 소유자가 아니면 단추가 없다.
export type FullKey = "forms" | "workspaces" | "webhooks" | "contacts";
const KO_AND: Record<string, string> = { forms: "과", workspaces: "와", webhooks: "과", contacts: "과" };
const KO_OBJ: Record<string, string> = { forms: "을", workspaces: "를", webhooks: "을", contacts: "를" };
export default function UpgradeNote({ locale, full, bizPay }: { locale: Locale; full: FullKey[]; bizPay: BizPay }) {
  const T = (k: string, v?: Record<string, string | number>) => t(locale, k, v);
  const ko = locale !== "en";
  const nm = (k: FullKey) => T(`settings.plan.upg.n.${k}`);
  let things = "";
  if (full.length) {
    const last = full[full.length - 1];
    if (ko) {
      const head = full.slice(0, -1);
      things = (head.length ? head.map((k, i) => nm(k) + (i === head.length - 1 ? KO_AND[k] : ",")).join(" ") + " " : "") + nm(last) + KO_OBJ[last];
    } else things = full.map(nm).join(", ");
  }
  const verb = T(full.includes("contacts") ? "settings.plan.upg.use" : "settings.plan.upg.make");
  const title = full.length ? T("settings.plan.upg.title", { things, verb }) : T("settings.plan.upg.titleDefault");
  const open = () => {
    if (bizPay.mode === "off") (quiry()?.open as ((o: { spot: string }) => void) | undefined)?.({ spot: "settings-plan-business" });
    else window.dispatchEvent(new Event(BIZ_OPEN));
  };
  return (
    <div className="q-upg">
      <div className="t"><b>{title}</b><span>{T("settings.plan.upg.body")}</span></div>
      {bizPay.mode !== "member" && <div className="actions"><button type="button" className="q-btn" onClick={open}>{T("settings.plan.bizStart")}</button></div>}
    </div>
  );
}
