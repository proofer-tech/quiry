"use client";

// 필터 사이드바: 체크박스나 선택을 바꾸면 바로 검색한다(검색어는 Enter)
export default function AutoForm({ action, children, className }: { action: string; children: React.ReactNode; className?: string }) {
  return (
    <form action={action} method="get" role="search" className={className}
      onChange={(e) => { const t = e.target as unknown as HTMLInputElement; if (t.type !== "text" && t.type !== "search") e.currentTarget.requestSubmit(); }}>
      {children}
    </form>
  );
}
