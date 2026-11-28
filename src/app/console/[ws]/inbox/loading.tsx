import { cookies, headers } from "next/headers";
import { isLocale, t } from "@/lib/i18n";
import { anonLocale } from "@/lib/locale";
import { InboxSkeleton } from "@/components/console/Skeleton";

export default async function Loading() {
  const c = (await cookies()).get("q_locale")?.value;
  const locale = isLocale(c) ? c : anonLocale((await headers()).get("accept-language"));
  return <InboxSkeleton locale={locale} filters={["console.inbox.filter.mine", "common.all", "console.common.unassigned", "console.inbox.filter.unread"].map((k) => t(locale, k))} />;
}
