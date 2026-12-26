"use client";
import { useState } from "react";
import LkIcon from "@/app/link/LkIcon";

// 수신 거부 확인 화면(시안 ConsentUnsubChoice): 누르면 이 사이트의 광고 수신만 거부하고, 결과 줄에서 다시 수신할 수 있다.
// 메일 보안 검사가 링크를 미리 열기만 해서는 거부되지 않는다.
type Labels = { submit: string; note: string; undo: string; undone: string; done: string };
const kstDate = (d: Date) => d.toLocaleDateString("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Seoul" }).replace(/\.\s*$/, "");

export function UnsubForm({ token, initialAt, L: t }: { token: string; initialAt: string | null; L: Labels }) {
  const [at, setAt] = useState<string | null>(initialAt);
  const [state, setState] = useState<"idle" | "busy" | "undone">("idle");
  const call = async (method: "POST" | "DELETE") => {
    setState("busy");
    const r = await fetch(`/api/send/unsub/${token}`, { method });
    if (!r.ok) return setState("idle");
    if (method === "POST") { setAt(kstDate(new Date())); setState("idle"); } else setState("undone");
  };
  if (state === "undone") return <p role="status" className="sd-un-done"><LkIcon name="check" /><span>{t.undone}</span></p>;
  if (at) return <p role="status" className="sd-un-done"><LkIcon name="check" /><span>{t.done.replace("{date}", at)} <button type="button" className="sd-un-link" disabled={state === "busy"} onClick={() => call("DELETE")}>{t.undo}</button></span></p>;
  return (
    <>
      <button type="button" className="sd-btn sd-un-submit" disabled={state === "busy"} onClick={() => call("POST")}>{t.submit}</button>
      <p className="sd-un-note">{t.note}</p>
    </>
  );
}
