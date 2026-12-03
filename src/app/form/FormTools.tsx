"use client";
import { useRef } from "react";
import Icon from "@/components/console/Icon";

// 검색, 상태, 정렬: GET 폼이다. 고르면 바로 보내고, 검색은 Enter 로 보낸다. 쪽은 처음으로 돌아간다.
export default function FormTools({ q, status, sort, per, kind, sorts, children }: { q: string; status: string; sort: string; per: number; kind: "list" | "archive"; sorts: [string, string][]; children?: React.ReactNode }) {
  const f = useRef<HTMLFormElement>(null);
  const go = () => f.current?.requestSubmit();
  const label = kind === "list" ? "설문" : "보관한 설문";
  return (
    <form ref={f} method="get" className="qf-tools">
      <label className="qf-srch"><Icon name="search" /><span className="sr-only">{label} 검색</span><input name="q" defaultValue={q} placeholder={`${label} 이름 검색`} /></label>
      {kind === "list" && (
        <select className="qf-input" name="status" defaultValue={status} aria-label="상태" onChange={go} style={{ width: 140 }}>
          <option value="">모든 상태</option><option value="open">공개 중</option><option value="closed">비공개</option><option value="locked">잠김</option>
        </select>
      )}
      <span className="qf-end" />
      {children}
      <select className="qf-input" name="sort" defaultValue={sort} aria-label="정렬" onChange={go} style={{ width: 150 }}>
        {sorts.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
      <input type="hidden" name="per" value={per} />
    </form>
  );
}
