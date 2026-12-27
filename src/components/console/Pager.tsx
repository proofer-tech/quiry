import Link from "next/link";
import Icon from "./Icon";

// 목록 아래의 쪽 번호와 이동. 설문 목록과 발송 목록이 같이 쓴다(cls 는 앱의 클래스 접두사: <cls>-pg, <cls>-pb, <cls>-gap)
export default function Pager({ cls, page, pages, href, prev, next }: { cls: "qf" | "sd"; page: number; pages: number; href: (n: number) => string; prev: string; next: string }) {
  const arrow = (to: number, label: string, icon: string, on: boolean) => on ? <Link className={`${cls}-pb`} aria-label={label} href={href(to)}><Icon name={icon} /></Link> : <span className={`${cls}-pb`} aria-label={label} aria-disabled="true"><Icon name={icon} /></span>;
  return (
    <div className={`${cls}-pg`}>
      {arrow(page - 1, prev, "left", page > 1)}
      {Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 1).map((n, i, a) => (
        <span key={n} style={{ display: "contents" }}>{i > 0 && n - a[i - 1] > 1 && <span className={`${cls}-gap`}>…</span>}
          <Link className={`${cls}-pb qf-num`} href={href(n)} aria-current={n === page ? "page" : undefined}>{n}</Link></span>
      ))}
      {arrow(page + 1, next, "chevronRight", page < pages)}
    </div>
  );
}
