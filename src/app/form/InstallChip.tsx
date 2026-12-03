import Link from "next/link";
import Icon from "@/components/console/Icon";

// 사이트 고르기 옆 설치 상태 칩(시안 FormList .instc): 코어와 설문 모듈이 다 확인되면 초록, 아니면 주황. 누르면 사이트에 설치 화면.
export default function InstallChip({ href, ok, here }: { href: string; ok: boolean; here?: boolean }) {
  return <Link className={`qf-instc ${ok ? "ok" : "memo"}`} href={href} title="사이트에 설치" aria-current={here ? "page" : undefined}>{ok ? "설치됨" : "설문 모듈 필요"}<Icon name="chevronRight" /></Link>;
}
