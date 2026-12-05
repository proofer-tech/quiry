import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: { absolute: "quiry link" }, robots: { index: false, follow: false } };

// 없거나 멈추거나 지운 짧은 주소: proxy.ts 가 이리로 다시 쓴다. 404 상태를 유지하려고 not-found 로 그린다(시안 LinkGone)
export default function LinkGonePage() {
  notFound();
}
