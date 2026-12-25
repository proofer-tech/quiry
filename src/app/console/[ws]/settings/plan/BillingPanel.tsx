"use client";

import type { Locale } from "@/lib/i18n";
import RecurringSection from "./RecurringSection";
import CardSection from "./CardSection";
import HistorySection from "./HistorySection";

// 결제 관리: 정기 결제, 결제 카드, 결제 내역 세 구역(시안 SettingsPlanBilling). 구역마다 컴포넌트가 따로 있다.
// 소유자가 아니면 보기만 한다. 단추는 소유자에게만 그리고, 서버 액션이 소유자를 한 번 더 확인한다.
export type BillView = {
  isOwner: boolean; plan: string; state: string | null; nextAt: string | null; graceUntil: string | null; cancelAt: string | null;
  card: { name: string | null; mask: string | null } | null;
  payments: { kind: string; amount: number; status: string; at: string }[];
  // 개별팩: 쓰는 팩(공급가, 매달 크레딧)과 빼기 예약일, 다음 결제일, 매달 결제액(VAT 포함), 팩 결제 내역
  pack?: { items: { pack: string; removeAt: string | null; price: number; credits: number }[]; nextAt: string | null; monthly: number; payments: { amount: number; status: string; mode: string | null; items: { pack: string; price: number }[]; at: string }[] } | null;
};
export default function BillingPanel({ locale, ws, v }: { locale: Locale; ws: string; v: BillView }) {
  return (
    <div id="billing" className="q-bl">
      <RecurringSection locale={locale} ws={ws} v={v} />
      <CardSection locale={locale} ws={ws} v={v} />
      <HistorySection locale={locale} v={v} />
    </div>
  );
}
