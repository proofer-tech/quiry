import { cookies, headers } from "next/headers";
import { isLocale } from "@/lib/i18n";
import { anonLocale } from "@/lib/locale";
import ErrorScreen from "@/components/error/ErrorScreen";

// 없는 주소: 시안 ErrorNotFound. HTTP 404 는 Next 가 유지한다
export default async function NotFound() {
  const c = (await cookies()).get("q_locale")?.value;
  return <ErrorScreen kind="notFound" locale={isLocale(c) ? c : anonLocale((await headers()).get("accept-language"))} />;
}
