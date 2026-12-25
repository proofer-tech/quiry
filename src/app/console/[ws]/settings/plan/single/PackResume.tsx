"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { t, type Locale } from "@/lib/i18n";
import { chargePacksAction } from "../card-actions";
import { PACK_KEY } from "./SinglePacks";

// 개별팩 카드 등록 결제창에서 돌아온 화면(요금제). 나가기 전에 남긴 표시가 30분 안에 있으면 카드가 있을 때만 첫 결제를 한 번만 요청한다. 다른 경로(Business+ 시작, 자동 충전, 카드 관리)로 카드 등록에 나가면 그쪽에서 이 표시를 지운다. 같은 버튼 두 번은 서버의 회차 행이 막는다.
export default function PackResume({ locale, ws, cardReady }: { locale: Locale; ws: string; cardReady: boolean }) {
  const router = useRouter(), done = useRef(false);
  const [state, setState] = useState<"idle" | "paying" | "err">("idle"), [err, setErr] = useState("");
  useEffect(() => {
    if (done.current || !cardReady) return;
    let m: { ws: string; packs: string[]; expected: number; at: number } | null = null;
    try { m = JSON.parse(sessionStorage.getItem(PACK_KEY) || "null"); } catch { /* 깨진 표시는 무시 */ }
    if (!m || m.ws !== ws || Date.now() - m.at > 30 * 60_000) return;
    done.current = true; sessionStorage.removeItem(PACK_KEY); setState("paying");
    chargePacksAction(ws, m.packs, m.expected).then((r) => {
      if (r.ok) router.refresh();
      else { setState("err"); setErr(t(locale, ["not_available", "unknown", "no_card"].includes(r.error) ? `settings.plan.cart.err.${r.error}` : r.error === "failed" ? "settings.plan.biz.err.failed" : "settings.plan.biz.err.other")); }
    }).catch(() => { setState("err"); setErr(t(locale, "settings.plan.biz.err.other")); });
  }, [ws, locale, router, cardReady]);
  useEffect(() => {
    if (state !== "paying") return;
    const id = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(id);
  }, [state, router]);
  if (state === "paying") return <div className="q-note" role="status"><b>{t(locale, "settings.plan.cart.paying")}</b> {t(locale, "settings.plan.cart.payingBody")}</div>;
  if (state === "err") return <div className="q-note warn" role="alert">{err}</div>;
  return null;
}
