import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { isLocale, type Locale } from "@/lib/i18n";
import { anonLocale } from "@/lib/locale";
import FamilyLandingB from "../FamilyLandingB";
import FamilyMotion from "../FamilyMotion";

// 확인용 임시 경로(아래쪽 절반만). quiry.me/ 연결은 76256565 가 하고, 그때 이 경로를 지운다
export const metadata: Metadata = { title: "quiry", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function Page() {
  const c = (await cookies()).get("q_locale")?.value;
  const L: Locale = isLocale(c) ? c : anonLocale((await headers()).get("accept-language"));
  return <div className="flb" lang={L}><FamilyMotion /><FamilyLandingB L={L} /></div>;
}
