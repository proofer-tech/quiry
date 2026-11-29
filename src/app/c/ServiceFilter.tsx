"use client";
import { useRouter } from "next/navigation";

// 서비스 셀렉트: 고르면 ?site= 로 이동한다(view 는 유지)
export default function ServiceFilter({ label, value, view, options }: { label: string; value: string; view: string; options: { id: string; label: string }[] }) {
  const r = useRouter();
  return (
    <label className="qw-select">
      <span className="sr">{label}</span>
      <select value={value} onChange={(e) => { const q = new URLSearchParams(); if (e.target.value) q.set("site", e.target.value); if (view) q.set("view", view); r.push(`/c${q.size ? `?${q}` : ""}`); }}>
        {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    </label>
  );
}
