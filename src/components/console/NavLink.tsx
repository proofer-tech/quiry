"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { t, type Locale } from "@/lib/i18n";
import Icon from "./Icon";
import { useSurveysHref } from "./SiteMark";

// 아이콘 레일 항목. 안 읽은 문의는 숫자 대신 파랑 점(경보 빨강을 쓰지 않는다), 개수는 접근성 이름에 넣는다.
// 767 이하에서는 같은 nav 가 아래 탭이 되어 아이콘 아래에 이름(.q-rail-label)이 보인다. mobile: 그 폭에서만 보이는 항목.
export default function NavLink({ href, label, icon, unread, locale = "ko", match = href, mobile, not, children, surveysOf }: {surveysOf?: string;  href: string; label: string; icon?: string; unread?: number; locale?: Locale; match?: string; mobile?: boolean; not?: string; children?: React.ReactNode }) {
  const path = usePathname();
  const own = useSurveysHref(surveysOf ?? ""); // surveysOf(워크스페이스 slug)가 있으면 지금 보는 사이트의 설문 목록으로 간다
  // form.quiry.me 는 /form 아래 화면으로 다시 쓰이므로 다시 쓴 경로로도 맞춰 본다
  const on = [match, `/form${match}`].some((m) => path === m || path.startsWith(m + "/")) && !(not && path.endsWith(not));
  const name = unread ? t(locale, "console.shell.navUnread", { label, count: unread }) : label;
  return (
    <Link href={surveysOf ? own : href} className={mobile ? "q-rail-item q-rail-m" : "q-rail-item"} title={name} aria-label={name} aria-current={on ? "page" : undefined}>
      {children ?? <Icon name={icon ?? ""} />}
      <span className="q-rail-label" aria-hidden="true">{label}</span>
      {unread ? <span className="q-rail-dot" aria-hidden="true" /> : null}
    </Link>
  );
}
