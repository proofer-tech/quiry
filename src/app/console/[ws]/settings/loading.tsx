import { cookies, headers } from "next/headers";
import { isLocale } from "@/lib/i18n";
import { anonLocale } from "@/lib/locale";
import { SettingsSkeleton } from "@/components/console/Skeleton";

export default async function Loading() {
  const c = (await cookies()).get("q_locale")?.value;
  const locale = isLocale(c) ? c : anonLocale((await headers()).get("accept-language"));
  return <SettingsSkeleton locale={locale} />;
}
