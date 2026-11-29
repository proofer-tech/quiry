import { cookies, headers } from "next/headers";
import { isLocale } from "@/lib/i18n";
import { anonLocale } from "@/lib/locale";
import { ContactDetailSkeleton } from "@/components/console/Skeleton";

// loading.tsx 는 params 를 받지 못한다(undefined). 경로가 필요한 값은 스켈레톤에서 상대 경로로 만든다
export default async function Loading() {
  const c = (await cookies()).get("q_locale")?.value;
  const locale = isLocale(c) ? c : anonLocale((await headers()).get("accept-language"));
  return <ContactDetailSkeleton locale={locale} />;
}
