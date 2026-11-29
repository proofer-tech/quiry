import { headers } from "next/headers";
import { anonLocale } from "@/lib/locale";
import { WidgetUnavailable } from "./[ws]/[widget]/WidgetError";

// /w/** 아래 없는 경로와 없는 사이트: 위젯 iframe 에 Next 기본 404 가 보이지 않게 한다. HTTP 404 는 유지한다
export default async function WidgetNotFound() {
  return <WidgetUnavailable locale={anonLocale((await headers()).get("accept-language"))} />;
}
