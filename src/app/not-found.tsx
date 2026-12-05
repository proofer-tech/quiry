import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { isLocale, t } from "@/lib/i18n";
import { anonLocale } from "@/lib/locale";
import { hostTitle } from "@/lib/host-brand";
import ErrorScreen from "@/components/error/ErrorScreen";

export async function generateMetadata(): Promise<Metadata> {
  const h = await headers();
  const c = (await cookies()).get("q_locale")?.value;
  const locale = isLocale(c) ? c : anonLocale(h.get("accept-language"));
  return { title: hostTitle(t(locale, "error.notFound.tab"), h.get("host"), locale) };
}

// 없는 주소: 시안 ErrorNotFound. HTTP 404 는 Next 가 유지한다
export default async function NotFound() {
  const c = (await cookies()).get("q_locale")?.value;
  return <ErrorScreen kind="notFound" locale={isLocale(c) ? c : anonLocale((await headers()).get("accept-language"))} />;
}
