"use client";
import { useRouter, usePathname, useSearchParams } from "next/navigation";

export default function PerPage({ per, options }: { per: number; options: number[] }) {
  const r = useRouter(), path = usePathname(), sp = useSearchParams();
  return (
    <label className="qf-per"><span className="sr-only">한 페이지에</span>
      <select className="qf-input" value={per} style={{ width: 110 }} onChange={(e) => { const n = new URLSearchParams(sp); n.set("per", e.target.value); n.delete("page"); r.replace(`${path}?${n}`); }}>
        {options.map((o) => <option key={o} value={o}>{o}개씩</option>)}
      </select>
    </label>
  );
}
