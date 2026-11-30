"use client";

import { quiry } from "@/components/embed/quiry";
import { trackEvent } from "@/components/track";

// 랜딩 버튼: 이 페이지에 붙은 quiry 위젯을 연다. spot 은 대화에 남는다(문의가 어느 버튼에서 왔는지).
// ponytail: 위젯이 아직 안 붙었으면 아무 일도 안 한다. 로더 스텁이 생기기 전 클릭은 드물다.
export default function OpenWidget({ spot, className, children }: { spot: string; className: string; children: React.ReactNode }) {
  return <button type="button" className={className} onClick={() => { trackEvent({ name: "cta_click", cta: "contact_sales", spot }); (quiry()?.open as ((o: { spot: string }) => void) | undefined)?.({ spot }); }}>{children}</button>;
}
