"use client";

import { useState } from "react";
import { t, type Locale } from "@/lib/i18n";

// 결제 관리 세 구역(정기 결제, 결제 카드, 결제 내역)이 같이 쓰는 문구, 숫자와 날짜 형식, 서버 액션 실행.
const KNOWN = ["flag_off", "not_available", "db_error", "forbidden", "invalid_buyer", "no_card", "not_business", "no_cancel_scheduled"];
export const vat = (supply: number) => supply + Math.round(supply * 0.1); // page.tsx 의 매달 결제액과 같은 계산
export function useBill(locale: Locale) {
  const T = (k: string, p?: Record<string, string | number>) => t(locale, k, p);
  const tag = locale === "en" ? "en-US" : "ko-KR";
  const n = (x: number) => x.toLocaleString(tag);
  const won = (x: number) => T("settings.plan.won", { n: n(x) });
  const date = (iso: string) => new Date(iso).toLocaleDateString(tag, { year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Seoul" });
  const day = (iso: string) => new Date(iso).toLocaleDateString(tag, { month: "long", day: "numeric", timeZone: "Asia/Seoul" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const fail = (e?: string) => setErr(T(`settings.plan.mg.err.${KNOWN.includes(e ?? "") ? e : "other"}`));
  const run = async (f: () => Promise<{ ok: boolean; error?: string }>) => {
    setErr(""); setBusy(true);
    try {
      const r = await f();
      if (r.ok) { window.location.reload(); return; } // ponytail: 서버 컴포넌트 값이 바뀌므로 통째로 다시 연다
      fail(r.error);
    } catch { fail(); }
    setBusy(false);
  };
  return { T, n, won, date, day, busy, setBusy, err, setErr, fail, run };
}
