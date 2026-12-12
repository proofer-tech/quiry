"use client";
import { useState } from "react";
import { ExportButton } from "@/components/console/ExportButton";

// 워크스페이스 데이터 내보내기: 앱을 고르고 내려받는다. 고른 앱이 없으면 버튼을 막는다
export default function ExportApps({ ws, name, apps, label, groupLabel }: { ws: string; name: string; apps: { id: string; label: string }[]; label: string; groupLabel: string }) {
  const [on, setOn] = useState<string[]>(apps.map((a) => a.id));
  return (
    <>
      <div role="group" aria-label={groupLabel} style={{ display: "flex", flexWrap: "wrap", gap: "8px 20px" }}>
        {apps.map((a) => (
          <label key={a.id} style={{ display: "inline-flex", alignItems: "center", gap: 8, minHeight: 32, cursor: "pointer" }}><input type="checkbox" style={{ width: 18, height: 18, accentColor: "var(--q-brand)" }} checked={on.includes(a.id)} onChange={(e) => setOn(e.target.checked ? [...on, a.id] : on.filter((x) => x !== a.id))} /> {a.label}</label>
        ))}
      </div>
      <div className="q-actions"><ExportButton ws={ws} name={name} label={label} apps={on} disabled={!on.length} /></div>
    </>
  );
}
