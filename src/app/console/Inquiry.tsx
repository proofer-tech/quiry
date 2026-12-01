"use client";
import { quiry } from "@/components/embed/quiry";
import { trackEvent } from "@/components/track";

// "도입 문의": PartnerDialog 와 같은 경로(프루퍼 quiry 위젯 open, spot 으로 어디서 눌렀는지 남긴다)
export default function Inquiry({ label, spot, className = "lk" }: { label: string; spot: string; className?: string }) {
  return <button type="button" className={className} onClick={() => { trackEvent({ name: "cta_click", cta: "contact_sales", spot }); (quiry()?.open as ((o: { spot: string }) => void) | undefined)?.({ spot }); }}>{label}</button>;
}
