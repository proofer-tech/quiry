import { t } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n";

// 하위 티켓이 본문을 채우기 전까지 앱 설정 화면 자리
export default function PlaceHolder({ L, title }: { L: Locale; title: string }) {
  return <section><h1 className="q-h1">{title}</h1><p style={{ color: "var(--q-ink-sub)" }}>{t(L, "settings.app.soon")}</p></section>;
}
