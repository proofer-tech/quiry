"use client";
import { useState } from "react";

// 실수로 거부했을 때 다시 받기. 누르면 고객의 메일 받기 값을 다시 켠다
export function UndoButton({ token, label, done }: { token: string; label: string; done: string }) {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  if (state === "done") return <p role="status" className="sd-un-done">{done}</p>;
  return <button type="button" className="sd-btn outline" disabled={state === "busy"} onClick={async () => {
    setState("busy");
    const r = await fetch(`/api/send/unsub/${token}`, { method: "DELETE" });
    setState(r.ok ? "done" : "idle");
  }}>{label}</button>;
}
