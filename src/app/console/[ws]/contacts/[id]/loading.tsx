import { cookies, headers } from "next/headers";
import { isLocale } from "@/lib/i18n";
import { anonLocale } from "@/lib/locale";
import { ContactDetailSkeleton } from "@/components/console/Skeleton";

export default async function Loading({ params }: { params: Promise<{ ws: string }> }) {
  const c = (await cookies()).get("q_locale")?.value;
  const locale = isLocale(c) ? c : anonLocale((await headers()).get("accept-language"));
  return <ContactDetailSkeleton ws={(await params).ws} locale={locale} />;
}
