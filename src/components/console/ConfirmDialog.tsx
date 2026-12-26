"use client";

import { useRef, useState } from "react";
import { t, type Locale } from "@/lib/i18n";

// 되돌릴 수 없는 일의 확인 대화상자. expect 를 주면 그 글자를 그대로 입력해야 확인 버튼이 눌린다.
// overflowWrap anywhere: 콘솔의 keep-all 아래에서 공백 없는 긴 이름(최대 200자)이 창 밖으로 나가지 않게 넘칠 때만 끊는다.
// action 은 서버 액션이고 FormData 로 hidden 값이 아닌 입력(typed)을 함께 받는다.
export default function ConfirmDialog({ locale, trigger, title, body, confirm, expect, expectHint, action, triggerClass = "q-btn danger" }: {
  locale: Locale; trigger: string; title: string; body: string; confirm: string; expect?: string; expectHint?: string;
  action: (f: FormData) => void | Promise<void>; triggerClass?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState("");
  const ok = expect === undefined || typed.trim() === expect;
  return (
    <>
      <button type="button" className={triggerClass} onClick={() => { setTyped(""); ref.current?.showModal(); }}>{trigger}</button>
      <dialog ref={ref} aria-labelledby="cd-title" style={{ border: "var(--q-hair) solid var(--q-line)", borderRadius: "var(--q-radius-lg, 12px)", padding: 24, maxWidth: 440, width: "calc(100% - 32px)", background: "var(--q-surface, #fff)", color: "inherit", overflowWrap: "anywhere" }}>
        <form action={action} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <h2 id="cd-title" style={{ margin: 0 }}>{title}</h2>
          <p style={{ margin: 0 }}>{body}</p>
          {expect !== undefined && (
            <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span className="q-muted">{expectHint}</span>
              <input className="q-input" name="typed" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
            </label>
          )}
          <div className="q-actions" style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" className="q-btn ghost" onClick={() => ref.current?.close()}>{t(locale, "common.cancel")}</button>
            <button className="q-btn danger-fill" disabled={!ok}>{confirm}</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
