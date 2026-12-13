import Link from "next/link";
import Icon from "@/components/console/Icon";
import { t, type Locale } from "@/lib/i18n";

// 사이트 고르기 옆 설치 상태 칩(시안 FormList .instc): 코어와 설문 모듈이 다 확인되면 초록, 아니면 주황. 누르면 사이트에 설치 화면.
export default function InstallChip({ href, ok, here, locale }: { href: string; ok: boolean; here?: boolean; locale: Locale }) {
  return <Link className={`qf-instc ${ok ? "ok" : "memo"}`} href={href} title={t(locale, "form.install.chip.title")} aria-current={here ? "page" : undefined}>{ok ? t(locale, "form.install.chip.ok") : t(locale, "form.install.chip.need")}<Icon name="chevronRight" /></Link>;
}
