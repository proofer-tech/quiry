"use client";
import { quiry } from "@/components/embed/quiry";
import { trackEvent } from "@/components/track";

// "도입 문의": PartnerDialog 와 같은 경로(프루퍼 quiry 위젯 open, spot 으로 어디서 눌렀는지 남긴다)
// message 는 입력칸에 채우는 첫 문장이다(전송하지 않는다)
export default function Inquiry({ label, spot, className = "lk", cta = "contact_sales", message }: { label: string; spot: string; className?: string; cta?: "contact_sales" | "refund"; message?: string }) {
  return <button type="button" className={className} onClick={() => { trackEvent({ name: "cta_click", cta, spot }); (quiry()?.open as ((o: { spot: string; message?: string }) => void) | undefined)?.({ spot, message }); }}>{label}</button>;
}
