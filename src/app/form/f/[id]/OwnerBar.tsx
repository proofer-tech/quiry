"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { t, type Locale } from "@/lib/i18n";
import { publishForm } from "../../actions";

// 편집 권한이 있는 멤버가 닫힌 설문의 단독 주소를 열었을 때 맨 위에 보이는 줄. 팝업(embed)에는 그리지 않는다.
export default function OwnerBar({ locale, kind, ws, id, listHref }: { locale: Locale; kind: "private" | "archived" | "deleted"; ws: string; id: string; listHref: string }) {
  const tt = (k: string) => t(locale, k);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [fail, setFail] = useState(false);
  return (
    <div className="ob" role="status">
      <span>{tt(`form.owner.${kind}`)}</span>
      {kind === "private"
        ? <button type="button" disabled={pending} onClick={() => start(async () => { setFail(!(await publishForm(ws, id))); router.refresh(); })}>{tt("form.owner.publish")}</button>
        : <a href={listHref}>{tt("form.owner.list")}</a>}
      {fail ? <span className="err">{tt("form.owner.fail")}</span> : null}
    </div>
  );
}
