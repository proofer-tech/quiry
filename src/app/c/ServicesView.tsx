"use client";
import Link from "next/link";
import { useState } from "react";

export type Svc = { id: string; href: string; name: string; initial: string; tone: string; favicon: string | null; unread: number; open: boolean; dim: boolean; aria: string };
export type Sec = { id: string; title: string; items: Svc[] };

// 서비스 서랍: 검색칸과 4열 아이콘 묶음. 검색은 이름에 글자가 들어 있는 서비스만 남긴다
export default function ServicesView({ placeholder, secs }: { placeholder: string; secs: Sec[] }) {
  const [q, setQ] = useState("");
  const f = q.trim().toLowerCase();
  return (
    <>
      <label className="qw-select">
        <span className="sr">{placeholder}</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} style={{ width: "100%", height: 44, padding: "0 14px", border: "1px solid var(--q-line)", borderRadius: "var(--q-radius-control)", background: "var(--q-surface)", fontSize: "var(--q-fs-input)" }} />
      </label>
      {secs.map((s) => {
        const items = s.items.filter((i) => !f || i.name.toLowerCase().includes(f));
        return items.length ? (
          <section key={s.id} className="qw-sec" aria-labelledby={`sv-${s.id}`}>
            <h2 id={`sv-${s.id}`}>{s.title}</h2>
            <ul className="qw-grid">
              {items.map((i) => (
                <li key={i.id}>
                  <Link className="qw-svc" href={i.href} aria-label={i.aria}>
                    <span className={`qw-icon${i.dim ? " dim" : ""}${i.favicon ? " has-img" : ""}`} style={i.favicon ? undefined : { background: i.tone }} aria-hidden="true">
                      {i.favicon ? <img src={i.favicon} alt="" /> : i.initial}
                      {i.unread > 0 && <span className="qw-badge">{i.unread}</span>}
                      {i.open && <span className="qw-open" />}
                    </span>
                    <span className="qw-name" aria-hidden="true">{i.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null;
      })}
    </>
  );
}
