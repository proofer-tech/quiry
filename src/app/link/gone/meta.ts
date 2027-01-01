import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { isLocale, t } from "@/lib/i18n";
import { anonLocale } from "@/lib/locale";

export async function generateMetadata(): Promise<Metadata> {
  const ck = (await cookies()).get("q_locale")?.value;
  const name = t(isLocale(ck) ? ck : anonLocale((await headers()).get("accept-language")), "title.name.link");
  return { title: { absolute: name }, openGraph: { siteName: name }, robots: { index: false, follow: false } };
}
