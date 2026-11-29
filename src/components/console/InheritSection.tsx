"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";

// 사이트 탭 섹션의 "워크스페이스와 같게 / 이 사이트만 따로" 선택과 같게일 때의 잠금(시안 .inh, .fbody, .from).
// 선택은 저장 버튼과 별개로 바로 서버에 반영하고(setOwn), 끝나면 화면을 다시 읽는다. 값 폼은 children 이다.
// ponytail: 전환하면 같은 폼의 저장하지 않은 입력은 사라진다. 섹션이 4~5개라 따로 폼을 나누지 않았다
export default function InheritSection({ title, own, locked, setOwn, wsHref, wsLabel, same, ownLabel, ariaLabel, first, children }: {
  title: string; own: boolean; locked: boolean; setOwn: (own: boolean) => Promise<boolean>; wsHref: string; wsLabel: string;
  same: string; ownLabel: string; ariaLabel: string; first?: boolean; children: ReactNode;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [val, setVal] = useState(own);
  const [prev, setPrev] = useState(own);
  if (prev !== own) { setPrev(own); setVal(own); } // 서버가 다시 읽은 값이 오면 따른다
  const pick = (next: boolean) => {
    if (next === val || locked || pending) return;
    setVal(next);
    start(async () => { const ok = await setOwn(next); if (!ok) setVal(!next); router.refresh(); });
  };
  const name = `inh-${title}`;
  return (
    <section className={first ? "q-sec first" : "q-sec"}>
      <div className="q-sech">
        <h2>{title}</h2>
        <span className="q-inh" role="radiogroup" aria-label={ariaLabel}>
          <label><input type="radio" name={name} value="workspace" checked={!val} disabled={locked || pending} onChange={() => pick(false)} />{same}</label>
          <label><input type="radio" name={name} value="site" checked={val} disabled={locked || pending} onChange={() => pick(true)} />{ownLabel}</label>
        </span>
      </div>
      <fieldset className="q-fbody" disabled={!val || locked}>{children}</fieldset>
      {!val && (
        <Link className="q-link q-from" href={wsHref}>{wsLabel}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9" /></svg>
        </Link>
      )}
    </section>
  );
}
