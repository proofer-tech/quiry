import { cookies, headers } from "next/headers";
import { isLocale, t } from "@/lib/i18n";
import { anonLocale } from "@/lib/locale";
import { ContactsBodySkeleton, ContactsSideSkeleton } from "@/components/console/Skeleton";

export default async function Loading() {
  const c = (await cookies()).get("q_locale")?.value;
  const locale = isLocale(c) ? c : anonLocale((await headers()).get("accept-language"));
  return (
    <div className="q-card q-shell q-crm">
      <ContactsSideSkeleton locale={locale} />
      <section className="q-res" aria-label={t(locale, "console.common.customerList")}><header className="q-res-head" /><ContactsBodySkeleton locale={locale} /></section>
    </div>
  );
}
