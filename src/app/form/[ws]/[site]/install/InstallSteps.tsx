"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Icon from "@/components/console/Icon";
import { t, type Locale } from "@/lib/i18n";

// 복사 버튼이 있는 코드 상자(시안 .codew)
export function Code({ text, locale }: { text: string; locale: Locale }) {
  const [done, setDone] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* 복사 권한이 없으면 그대로 둔다 */ } };
  return <div className="qi-codew"><code className="qi-code">{text}</code><button type="button" className="qf-btn outline xs" onClick={copy}>{done ? t(locale, "form.install.copied") : t(locale, "form.install.copy")}</button></div>;
}

// 2단계 설문 모듈 붙이기: 머리줄(상태 칩, 다시 확인), 넣는 방법 탭
export function ModuleStep({ ai, code, seen, chip, no, now, locale }: { ai: string; code: string; seen: boolean; chip: string; no: string; now: boolean; locale: Locale }) {
  const [tab, setTab] = useState<"ai" | "code">("ai");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <li className={`qi-step ${seen ? "done" : now ? "now" : ""}`}>
      <span className="qi-no" aria-label={seen ? t(locale, "form.install.done") : undefined}>{seen ? <Icon name="checkForm" /> : no}</span>
      <div className="qi-bd">
        <div className="qi-hd"><h2>{t(locale, "form.install.m.title")}</h2><span className={`qf-chip ${seen ? "ok" : "memo"}`}>{chip}</span>
          {/* 다시 확인: 서버에서 지금 상태를 다시 읽는다 */}
          <button type="button" className="qf-btn outline xs qi-end" disabled={pending} onClick={() => start(() => router.refresh())}><Icon name="refresh" />{pending ? t(locale, "form.install.m.checking") : t(locale, "form.install.m.recheck")}</button></div>
        <p className="qf-sub">{t(locale, "form.install.m.sub")}</p>
        <div className="qi-seg" role="tablist" aria-label={t(locale, "form.install.m.way")}>
          <button type="button" role="tab" aria-selected={tab === "ai"} onClick={() => setTab("ai")}>{t(locale, "form.install.m.ai")}</button>
          <button type="button" role="tab" aria-selected={tab === "code"} onClick={() => setTab("code")}>{t(locale, "form.install.m.code")}</button>
        </div>
        <Code text={tab === "ai" ? ai : code} locale={locale} />
      </div>
    </li>
  );
}
