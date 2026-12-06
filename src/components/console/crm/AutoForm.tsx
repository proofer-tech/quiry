"use client";

// 필터 사이드바: 체크박스나 선택을 바꾸면 바로 검색한다(검색어는 Enter)
export default function AutoForm({ action, children, className }: { action: string; children: React.ReactNode; className?: string }) {
  return (
    <form action={action} method="get" role="search" className={className}
      onSubmit={(e) => {
        // 검색 저장(서버 액션 단추)이 폼에 심는 $ACTION_ 입력이 주소로 새지 않게, 일반 검색일 때는 잠깐 끈다
        const sub = (e.nativeEvent as SubmitEvent).submitter;
        if (sub?.hasAttribute("formaction")) return;
        const off = [...e.currentTarget.querySelectorAll<HTMLInputElement>('input[name^="$ACTION_"]')];
        off.forEach((i) => { i.disabled = true; });
        setTimeout(() => off.forEach((i) => { i.disabled = false; }), 0);
      }}
      onChange={(e) => { const t = e.target as unknown as HTMLInputElement; if (t.type !== "text" && t.type !== "search") e.currentTarget.requestSubmit(); }}>
      {/* 엔터가 첫 제출 단추로 가므로, 검색 저장 앞에 일반 검색 단추를 둔다 */}
      <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true" />
      {children}
    </form>
  );
}
